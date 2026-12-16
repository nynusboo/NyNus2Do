use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use chrono::{DateTime, Duration, Local, NaiveDate, NaiveDateTime, NaiveTime, TimeZone, Utc};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use url::Url;

use crate::storage::CalendarAccount;

static HTTP_CLIENT: OnceLock<reqwest::Client> = OnceLock::new();

fn http_client() -> &'static reqwest::Client {
    HTTP_CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(20))
            .pool_max_idle_per_host(2)
            .pool_idle_timeout(std::time::Duration::from_secs(30))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new())
    })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarEvent {
    pub id: String,
    #[serde(default)]
    pub raw_event_id: Option<String>,
    pub account_id: String,
    pub account_email: String,
    pub account_color: String,
    pub title: String,
    pub start_iso: String,
    pub end_iso: String,
    pub all_day: bool,
    #[serde(default)]
    pub location: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpsertGoogleEventResult {
    pub event_id: String,
    pub updated_account: CalendarAccount,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountSyncError {
    pub account_id: String,
    pub email: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncResult {
    pub events: Vec<CalendarEvent>,
    pub updated_accounts: Vec<CalendarAccount>,
    pub errors: Vec<AccountSyncError>,
}

#[derive(Debug, Deserialize)]
struct GoogleTokenResponse {
    access_token: String,
    #[serde(default)]
    refresh_token: Option<String>,
    #[serde(default)]
    expires_in: Option<i64>,
    #[serde(default)]
    scope: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GoogleUserInfo {
    email: String,
}

#[derive(Debug, Deserialize)]
struct GoogleEventsList {
    #[serde(default)]
    items: Vec<GoogleEventItem>,
}

#[derive(Debug, Deserialize)]
struct GoogleEventItem {
    id: String,
    #[serde(default)]
    summary: Option<String>,
    #[serde(default)]
    location: Option<String>,
    #[serde(default)]
    status: Option<String>,
    #[serde(default)]
    start: Option<GoogleEventDateTime>,
    #[serde(default)]
    end: Option<GoogleEventDateTime>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GoogleEventDateTime {
    #[serde(default)]
    date_time: Option<String>,
    #[serde(default)]
    date: Option<String>,
}

fn now_unix_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn generate_pkce_pair() -> (String, String) {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    let verifier = URL_SAFE_NO_PAD.encode(bytes);
    let digest = Sha256::digest(verifier.as_bytes());
    let challenge = URL_SAFE_NO_PAD.encode(digest);
    (verifier, challenge)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OAuthStatus {
    pub has_env_client_id: bool,
}

fn read_dotenv_value(key: &str) -> Option<String> {
    let manifest_env = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../.env");
    let candidates = [
        std::path::PathBuf::from(".env"),
        std::path::PathBuf::from("../.env"),
        std::path::PathBuf::from("../../.env"),
        manifest_env,
    ];
    for path in candidates {
        let Ok(content) = std::fs::read_to_string(path) else {
            continue;
        };
        for line in content.lines() {
            let trimmed = line.trim();
            if trimmed.is_empty() || trimmed.starts_with('#') {
                continue;
            }
            if let Some((k, v)) = trimmed.split_once('=') {
                if k.trim() == key {
                    let val = v.trim().trim_matches('"').trim_matches('\'').trim();
                    if !val.is_empty() {
                        return Some(val.to_string());
                    }
                }
            }
        }
    }
    None
}

fn resolve_single_credential(
    provided: Option<&str>,
    keys: &[(&str, Option<&str>)],
) -> String {
    if let Some(val) = provided.map(str::trim).filter(|s| !s.is_empty()) {
        return val.to_string();
    }
    for (env_key, compile_time) in keys {
        if let Ok(val) = std::env::var(env_key) {
            let trimmed = val.trim();
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }
        if let Some(val) = read_dotenv_value(env_key) {
            return val;
        }
        if let Some(val) = compile_time.map(str::trim).filter(|s| !s.is_empty()) {
            return val.to_string();
        }
    }
    String::new()
}

pub fn resolve_oauth_credentials(
    provided_id: Option<&str>,
    provided_secret: Option<&str>,
) -> (String, String) {
    let client_id = resolve_single_credential(
        provided_id,
        &[
            ("NYNUS2DO_GOOGLE_CLIENT_ID", option_env!("NYNUS2DO_GOOGLE_CLIENT_ID")),
            ("GLASSDO_GOOGLE_CLIENT_ID", option_env!("GLASSDO_GOOGLE_CLIENT_ID")),
        ],
    );
    let client_secret = resolve_single_credential(
        provided_secret,
        &[
            ("NYNUS2DO_GOOGLE_CLIENT_SECRET", option_env!("NYNUS2DO_GOOGLE_CLIENT_SECRET")),
            ("GLASSDO_GOOGLE_CLIENT_SECRET", option_env!("GLASSDO_GOOGLE_CLIENT_SECRET")),
        ],
    );
    (client_id, client_secret)
}

#[tauri::command]
pub fn get_oauth_status() -> OAuthStatus {
    let (cid, _) = resolve_oauth_credentials(None, None);
    OAuthStatus {
        has_env_client_id: !cid.is_empty(),
    }
}

fn pick_palette_color(seed: &str) -> String {
    let palette = [
        "#D9A441", "#E07A5F", "#84A98C", "#C89B6E", "#B5838D", "#E2B76B",
    ];
    let sum: usize = seed.bytes().map(|b| b as usize).sum();
    palette[sum % palette.len()].to_string()
}

#[tauri::command]
pub async fn connect_google_account(
    app: AppHandle,
    client_id: Option<String>,
    client_secret: Option<String>,
) -> Result<CalendarAccount, String> {
    let (resolved_id, resolved_secret) =
        resolve_oauth_credentials(client_id.as_deref(), client_secret.as_deref());
    let trimmed_id = resolved_id.trim();
    if trimmed_id.is_empty() {
        return Err("Chưa có Google OAuth Client ID. Hãy nhập Client ID 1 lần hoặc cấu hình GLASSDO_GOOGLE_CLIENT_ID.".to_string());
    }

    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| format!("Không thể mở cổng loopback OAuth: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| format!("Không thể lấy cổng loopback: {e}"))?
        .port();
    let redirect_uri = format!("http://127.0.0.1:{port}/callback");

    let (verifier, challenge) = generate_pkce_pair();
    let mut state_bytes = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut state_bytes);
    let state = URL_SAFE_NO_PAD.encode(state_bytes);

    let mut auth_url = Url::parse("https://accounts.google.com/o/oauth2/v2/auth")
        .map_err(|e| format!("Invalid auth URL: {e}"))?;
    auth_url
        .query_pairs_mut()
        .append_pair("client_id", trimmed_id)
        .append_pair("redirect_uri", &redirect_uri)
        .append_pair("response_type", "code")
        .append_pair(
            "scope",
            "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/userinfo.email",
        )
        .append_pair("access_type", "offline")
        .append_pair("include_granted_scopes", "true")
        .append_pair("prompt", "consent select_account")
        .append_pair("code_challenge", &challenge)
        .append_pair("code_challenge_method", "S256")
        .append_pair("state", &state);

    app.opener()
        .open_url(auth_url.as_str(), None::<&str>)
        .map_err(|e| format!("Không thể mở trình duyệt đăng nhập Google: {e}"))?;

    let accept_fut = async {
        loop {
            let (mut socket, _) = listener
                .accept()
                .await
                .map_err(|e| format!("Lỗi nhận callback OAuth: {e}"))?;
            let mut buf = vec![0u8; 4096];
            let n = socket
                .read(&mut buf)
                .await
                .map_err(|e| format!("Lỗi đọc request OAuth: {e}"))?;
            let req_str = String::from_utf8_lossy(&buf[..n]);
            let first_line = req_str.lines().next().unwrap_or("");
            let path = first_line.split_whitespace().nth(1).unwrap_or("/");

            if path.starts_with("/favicon.ico") {
                let _ = socket
                    .write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n")
                    .await;
                continue;
            }

            let full_url = Url::parse(&format!("http://127.0.0.1:{port}{path}"))
                .map_err(|e| format!("Callback URL không hợp lệ: {e}"))?;
            let params: HashMap<String, String> = full_url.query_pairs().into_owned().collect();

            if let Some(err) = params.get("error") {
                let html = format!(
                    "<html><body style='font-family:system-ui;padding:32px;background:#0f172a;color:#f8fafc;'><h2>Đăng nhập Google bị huỷ</h2><p>{err}</p></body></html>"
                );
                let resp = format!(
                    "HTTP/1.1 400 Bad Request\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\n\r\n{}",
                    html.len(),
                    html
                );
                let _ = socket.write_all(resp.as_bytes()).await;
                return Err(format!("Google từ chối cấp quyền: {err}"));
            }

            if params.get("state").map(|s| s.as_str()) != Some(state.as_str()) {
                return Err("Trạng thái OAuth (state) không khớp.".to_string());
            }

            if let Some(code) = params.get("code") {
                let html = r#"<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>NyNus2Do — Google Connected</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Display",system-ui,sans-serif;background:radial-gradient(circle at 20% 20%,#4a3619,#14100b 70%);color:#fffaf2}.card{padding:36px 42px;border-radius:24px;background:rgba(255,248,235,0.08);border:1px solid rgba(255,243,220,0.24);box-shadow:inset 0 1px 0 rgba(255,247,232,0.35),0 24px 60px rgba(0,0,0,0.45);backdrop-filter:blur(24px);text-align:center;max-width:360px}h2{margin:12px 0 8px;font-size:20px;font-weight:600}p{margin:0;font-size:14px;color:rgba(255,245,228,0.74);line-height:1.5}</style></head><body><div class="card"><div style="font-size:32px;color:#d9a441">✓</div><h2>Đã kết nối Google Calendar</h2><p>Bạn có thể đóng tab trình duyệt này và quay lại widget NyNus2Do.</p></div></body></html>"#;
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\n\r\n{}",
                    html.len(),
                    html
                );
                let _ = socket.write_all(resp.as_bytes()).await;
                return Ok(code.clone());
            }

            return Err("Không tìm thấy authorization code trong callback.".to_string());
        }
    };

    let code = tokio::time::timeout(std::time::Duration::from_secs(180), accept_fut)
        .await
        .map_err(|_| "Hết thời gian chờ đăng nhập Google (180 giây).".to_string())??;

    let client = http_client();
    let mut form = vec![
        ("code", code.as_str()),
        ("client_id", trimmed_id),
        ("redirect_uri", redirect_uri.as_str()),
        ("grant_type", "authorization_code"),
        ("code_verifier", verifier.as_str()),
    ];
    let trimmed_secret = resolved_secret.trim().to_string();
    if !trimmed_secret.is_empty() {
        form.push(("client_secret", trimmed_secret.as_str()));
    }

    let token_res = client
        .post("https://oauth2.googleapis.com/token")
        .form(&form)
        .send()
        .await
        .map_err(|e| format!("Lỗi trao đổi token Google: {e}"))?;

    if !token_res.status().is_success() {
        let body = token_res.text().await.unwrap_or_default();
        return Err(format!("Google Token API lỗi: {body}"));
    }

    let tokens: GoogleTokenResponse = token_res
        .json()
        .await
        .map_err(|e| format!("Không đọc được token Google: {e}"))?;

    if let Some(ref granted) = tokens.scope {
        if !granted.contains("calendar") {
            return Err(
                "Bạn chưa tick cấp quyền xem & đồng bộ Google Calendar. Hãy bấm 'Tiếp tục với Google' lại và tick chọn ô quyền Lịch trước khi bấm Tiếp tục."
                    .to_string(),
            );
        }
    }

    let user_res = client
        .get("https://www.googleapis.com/oauth2/v2/userinfo")
        .bearer_auth(&tokens.access_token)
        .send()
        .await
        .map_err(|e| format!("Không lấy được email tài khoản Google: {e}"))?;

    if !user_res.status().is_success() {
        let body = user_res.text().await.unwrap_or_default();
        return Err(format!("Google UserInfo lỗi: {body}"));
    }

    let user: GoogleUserInfo = user_res
        .json()
        .await
        .map_err(|e| format!("Không parse được thông tin tài khoản Google: {e}"))?;

    let expires_at = now_unix_secs() + tokens.expires_in.unwrap_or(3600);
    let id = format!("gcal_{}_{}", now_unix_secs(), &user.email);

    Ok(CalendarAccount {
        id,
        color: pick_palette_color(&user.email),
        email: user.email,
        kind: "google_oauth".to_string(),
        ics_url: None,
        access_token: Some(tokens.access_token),
        refresh_token: tokens.refresh_token,
        expires_at: Some(expires_at),
        enabled: true,
    })
}

async fn refresh_google_token(
    client: &reqwest::Client,
    account: &mut CalendarAccount,
    client_id: &str,
    client_secret: &str,
) -> Result<String, String> {
    let now = now_unix_secs();
    if let (Some(token), Some(exp)) = (&account.access_token, account.expires_at) {
        if exp - now > 60 {
            return Ok(token.clone());
        }
    }

    let refresh = account
        .refresh_token
        .clone()
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Thiếu refresh_token. Hãy kết nối lại Gmail này.".to_string())?;

    if client_id.trim().is_empty() {
        return Err("Thiếu Google OAuth Client ID để làm mới token.".to_string());
    }

    let mut form = vec![
        ("client_id", client_id.trim()),
        ("refresh_token", refresh.as_str()),
        ("grant_type", "refresh_token"),
    ];
    if !client_secret.trim().is_empty() {
        form.push(("client_secret", client_secret.trim()));
    }

    let res = client
        .post("https://oauth2.googleapis.com/token")
        .form(&form)
        .send()
        .await
        .map_err(|e| format!("Lỗi làm mới token Google: {e}"))?;

    if !res.status().is_success() {
        let body = res.text().await.unwrap_or_default();
        return Err(format!("Làm mới token thất bại: {body}"));
    }

    let parsed: GoogleTokenResponse = res
        .json()
        .await
        .map_err(|e| format!("Parse refresh token response thất bại: {e}"))?;

    account.access_token = Some(parsed.access_token.clone());
    account.expires_at = Some(now + parsed.expires_in.unwrap_or(3600));
    if let Some(new_refresh) = parsed.refresh_token {
        account.refresh_token = Some(new_refresh);
    }
    Ok(parsed.access_token)
}

#[tauri::command]
pub async fn sync_calendar_events(
    accounts: Vec<CalendarAccount>,
    client_id: Option<String>,
    client_secret: Option<String>,
) -> Result<SyncResult, String> {
    let client = http_client();

    let today_start = Local::now()
        .date_naive()
        .and_hms_opt(0, 0, 0)
        .and_then(|dt| Local.from_local_datetime(&dt).single())
        .unwrap_or_else(Local::now);
    let range_start = today_start - Duration::days(30);
    let range_end = today_start + Duration::days(60);

    let time_min_rfc = range_start.to_rfc3339();
    let time_max_rfc = range_end.to_rfc3339();

    let (cid, csecret) =
        resolve_oauth_credentials(client_id.as_deref(), client_secret.as_deref());

    let mut all_events: Vec<CalendarEvent> = Vec::new();
    let mut updated_accounts = accounts.clone();
    let mut errors: Vec<AccountSyncError> = Vec::new();

    for acc in updated_accounts.iter_mut() {
        if !acc.enabled {
            continue;
        }

        if acc.kind == "google_oauth" {
            match refresh_google_token(&client, acc, &cid, &csecret).await {
                Ok(token) => {
                    let mut url = Url::parse(
                        "https://www.googleapis.com/calendar/v3/calendars/primary/events",
                    )
                    .unwrap();
                    url.query_pairs_mut()
                        .append_pair("singleEvents", "true")
                        .append_pair("orderBy", "startTime")
                        .append_pair("maxResults", "250")
                        .append_pair("timeMin", &time_min_rfc)
                        .append_pair("timeMax", &time_max_rfc);

                    match client.get(url).bearer_auth(&token).send().await {
                        Ok(res) if res.status().is_success() => {
                            match res.json::<GoogleEventsList>().await {
                                Ok(list) => {
                                    for item in list.items {
                                        if item.status.as_deref() == Some("cancelled") {
                                            continue;
                                        }
                                        let Some(start) = item.start else { continue };
                                        let (start_iso, all_day) =
                                            if let Some(dt) = start.date_time {
                                                (dt, false)
                                            } else if let Some(d) = start.date {
                                                (format!("{d}T00:00:00"), true)
                                            } else {
                                                continue;
                                            };
                                        let end_iso = item
                                            .end
                                            .and_then(|e| {
                                                e.date_time
                                                    .or_else(|| e.date.map(|d| format!("{d}T23:59:59")))
                                            })
                                            .unwrap_or_else(|| start_iso.clone());

                                        all_events.push(CalendarEvent {
                                            id: format!("{}_{}", acc.id, item.id),
                                            raw_event_id: Some(item.id),
                                            account_id: acc.id.clone(),
                                            account_email: acc.email.clone(),
                                            account_color: acc.color.clone(),
                                            title: item
                                                .summary
                                                .unwrap_or_else(|| "(Không có tiêu đề)".to_string()),
                                            start_iso,
                                            end_iso,
                                            all_day,
                                            location: item.location,
                                        });
                                    }
                                }
                                Err(e) => errors.push(AccountSyncError {
                                    account_id: acc.id.clone(),
                                    email: acc.email.clone(),
                                    message: format!("Lỗi đọc sự kiện Google: {e}"),
                                }),
                            }
                        }
                        Ok(res) => {
                            let status = res.status();
                            let body = res.text().await.unwrap_or_default();
                            let message = if status.as_u16() == 403
                                && (body.contains("ACCESS_TOKEN_SCOPE_INSUFFICIENT")
                                    || body.contains("insufficientPermissions"))
                            {
                                "Tài khoản chưa được tick cấp quyền xem Google Calendar. Hãy bấm 'Tiếp tục với Google' lại và nhớ tick chọn ô cấp quyền Google Calendar trên trình duyệt.".to_string()
                            } else {
                                format!("Google Calendar API ({status}): {body}")
                            };
                            errors.push(AccountSyncError {
                                account_id: acc.id.clone(),
                                email: acc.email.clone(),
                                message,
                            });
                        }
                        Err(e) => errors.push(AccountSyncError {
                            account_id: acc.id.clone(),
                            email: acc.email.clone(),
                            message: format!("Không kết nối được Google Calendar: {e}"),
                        }),
                    }
                }
                Err(msg) => errors.push(AccountSyncError {
                    account_id: acc.id.clone(),
                    email: acc.email.clone(),
                    message: msg,
                }),
            }
        } else if acc.kind == "ical_url" {
            let Some(ics_url) = acc.ics_url.as_ref().filter(|u| !u.trim().is_empty()) else {
                errors.push(AccountSyncError {
                    account_id: acc.id.clone(),
                    email: acc.email.clone(),
                    message: "Link iCal (.ics) bị trống.".to_string(),
                });
                continue;
            };

            match client.get(ics_url.trim()).send().await {
                Ok(res) if res.status().is_success() => match res.text().await {
                    Ok(body) => {
                        let parsed = parse_ics_events(
                            &body,
                            acc,
                            range_start.date_naive(),
                            range_end.date_naive(),
                        );
                        all_events.extend(parsed);
                    }
                    Err(e) => errors.push(AccountSyncError {
                        account_id: acc.id.clone(),
                        email: acc.email.clone(),
                        message: format!("Lỗi đọc nội dung iCal: {e}"),
                    }),
                },
                Ok(res) => errors.push(AccountSyncError {
                    account_id: acc.id.clone(),
                    email: acc.email.clone(),
                    message: format!("Tải link iCal thất bại (HTTP {}).", res.status()),
                }),
                Err(e) => errors.push(AccountSyncError {
                    account_id: acc.id.clone(),
                    email: acc.email.clone(),
                    message: format!("Không tải được link iCal: {e}"),
                }),
            }
        }
    }

    all_events.sort_by(|a, b| a.start_iso.cmp(&b.start_iso));

    Ok(SyncResult {
        events: all_events,
        updated_accounts,
        errors,
    })
}

fn build_google_event_payload(
    title: &str,
    notes: Option<&str>,
    date: &str,
    start_time: Option<&str>,
    end_time: Option<&str>,
    all_day: bool,
) -> Result<serde_json::Value, String> {
    let parsed_date = NaiveDate::parse_from_str(date.trim(), "%Y-%m-%d")
        .map_err(|_| format!("Ngày không hợp lệ (cần YYYY-MM-DD): {date}"))?;

    let start_clean = start_time.map(str::trim).filter(|s| !s.is_empty());
    let (start_val, end_val) = if all_day || start_clean.is_none() {
        let next_day = parsed_date + Duration::days(1);
        (
            serde_json::json!({ "date": parsed_date.format("%Y-%m-%d").to_string() }),
            serde_json::json!({ "date": next_day.format("%Y-%m-%d").to_string() }),
        )
    } else {
        let st = NaiveTime::parse_from_str(start_clean.unwrap(), "%H:%M")
            .map_err(|_| "Giờ bắt đầu không hợp lệ (cần HH:mm).".to_string())?;
        let start_naive = parsed_date.and_time(st);
        let start_dt = Local
            .from_local_datetime(&start_naive)
            .earliest()
            .unwrap_or_else(Local::now);

        let end_dt = end_time
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .and_then(|s| NaiveTime::parse_from_str(s, "%H:%M").ok())
            .filter(|&et| et > st)
            .map(|et| {
                Local
                    .from_local_datetime(&parsed_date.and_time(et))
                    .earliest()
                    .unwrap_or_else(|| start_dt + Duration::hours(1))
            })
            .unwrap_or_else(|| start_dt + Duration::hours(1));

        (
            serde_json::json!({ "dateTime": start_dt.to_rfc3339() }),
            serde_json::json!({ "dateTime": end_dt.to_rfc3339() }),
        )
    };

    let mut payload = serde_json::json!({
        "summary": title.trim(),
        "start": start_val,
        "end": end_val,
    });
    if let Some(desc) = notes.map(str::trim).filter(|s| !s.is_empty()) {
        payload["description"] = serde_json::Value::String(desc.to_string());
    }
    Ok(payload)
}

fn check_write_scope_error(status: reqwest::StatusCode, body: &str) -> String {
    if status.as_u16() == 403
        && (body.contains("insufficientPermissions")
            || body.contains("ACCESS_TOKEN_SCOPE_INSUFFICIENT"))
    {
        "NEED_WRITE_SCOPE:Tài khoản hiện chỉ có quyền đọc. Bấm 'Tiếp tục với Google' 1 lần nữa để bật đồng bộ 2 chiều."
            .to_string()
    } else {
        format!("Google Calendar API ({status}): {body}")
    }
}

#[tauri::command]
pub async fn upsert_google_event(
    mut account: CalendarAccount,
    event_id: Option<String>,
    title: String,
    notes: Option<String>,
    date: String,
    start_time: Option<String>,
    end_time: Option<String>,
    all_day: bool,
    client_id: Option<String>,
    client_secret: Option<String>,
) -> Result<UpsertGoogleEventResult, String> {
    if account.kind != "google_oauth" {
        return Err("Chỉ hỗ trợ đồng bộ 2 chiều với tài khoản Google OAuth.".to_string());
    }

    let client = http_client();
    let (cid, csecret) =
        resolve_oauth_credentials(client_id.as_deref(), client_secret.as_deref());
    let token = refresh_google_token(client, &mut account, &cid, &csecret).await?;

    let payload = build_google_event_payload(
        &title,
        notes.as_deref(),
        &date,
        start_time.as_deref(),
        end_time.as_deref(),
        all_day,
    )?;

    let existing_id = event_id.as_deref().map(str::trim).filter(|s| !s.is_empty());
    let res = if let Some(eid) = existing_id {
        let mut patch_url =
            Url::parse("https://www.googleapis.com/calendar/v3/calendars/primary/events")
                .map_err(|e| format!("Invalid Google Calendar URL: {e}"))?;
        patch_url
            .path_segments_mut()
            .map_err(|_| "Cannot modify URL path".to_string())?
            .push(eid);
        let patch_res = client
            .patch(patch_url)
            .bearer_auth(&token)
            .json(&payload)
            .send()
            .await
            .map_err(|e| format!("Lỗi cập nhật Google Calendar: {e}"))?;

        if patch_res.status().as_u16() == 404 || patch_res.status().as_u16() == 410 {
            client
                .post("https://www.googleapis.com/calendar/v3/calendars/primary/events")
                .bearer_auth(&token)
                .json(&payload)
                .send()
                .await
                .map_err(|e| format!("Lỗi tạo sự kiện Google Calendar: {e}"))?
        } else {
            patch_res
        }
    } else {
        client
            .post("https://www.googleapis.com/calendar/v3/calendars/primary/events")
            .bearer_auth(&token)
            .json(&payload)
            .send()
            .await
            .map_err(|e| format!("Lỗi tạo sự kiện Google Calendar: {e}"))?
    };

    if !res.status().is_success() {
        let status = res.status();
        let body = res.text().await.unwrap_or_default();
        return Err(check_write_scope_error(status, &body));
    }

    let created: GoogleEventItem = res
        .json()
        .await
        .map_err(|e| format!("Không đọc được phản hồi từ Google Calendar: {e}"))?;

    Ok(UpsertGoogleEventResult {
        event_id: created.id,
        updated_account: account,
    })
}

#[tauri::command]
pub async fn delete_google_event(
    mut account: CalendarAccount,
    event_id: String,
    client_id: Option<String>,
    client_secret: Option<String>,
) -> Result<CalendarAccount, String> {
    if account.kind != "google_oauth" || event_id.trim().is_empty() {
        return Ok(account);
    }

    let client = http_client();
    let (cid, csecret) =
        resolve_oauth_credentials(client_id.as_deref(), client_secret.as_deref());
    let token = refresh_google_token(client, &mut account, &cid, &csecret).await?;

    let mut del_url =
        Url::parse("https://www.googleapis.com/calendar/v3/calendars/primary/events")
            .map_err(|e| format!("Invalid Google Calendar URL: {e}"))?;
    del_url
        .path_segments_mut()
        .map_err(|_| "Cannot modify URL path".to_string())?
        .push(event_id.trim());

    let res = client
        .delete(del_url)
        .bearer_auth(&token)
        .send()
        .await
        .map_err(|e| format!("Lỗi xoá sự kiện trên Google Calendar: {e}"))?;

    let status = res.status();
    if status.is_success() || status.as_u16() == 404 || status.as_u16() == 410 {
        return Ok(account);
    }

    let body = res.text().await.unwrap_or_default();
    Err(check_write_scope_error(status, &body))
}

fn unfold_ics_lines(raw: &str) -> Vec<String> {
    let mut lines: Vec<String> = Vec::new();
    for line in raw.replace("\r\n", "\n").lines() {
        if (line.starts_with(' ') || line.starts_with('\t')) && !lines.is_empty() {
            if let Some(last) = lines.last_mut() {
                last.push_str(line.trim_start_matches([' ', '\t']));
            }
        } else {
            lines.push(line.to_string());
        }
    }
    lines
}

fn unescape_ics_text(input: &str) -> String {
    input
        .replace("\\n", " ")
        .replace("\\N", " ")
        .replace("\\,", ",")
        .replace("\\;", ";")
        .replace("\\\\", "\\")
}

fn parse_ics_datetime(raw_val: &str) -> Option<(DateTime<Local>, bool)> {
    let val = raw_val.trim();
    if val.len() == 8 && val.chars().all(|c| c.is_ascii_digit()) {
        let date = NaiveDate::parse_from_str(val, "%Y%m%d").ok()?;
        let dt = date.and_hms_opt(0, 0, 0)?;
        let local_dt = Local.from_local_datetime(&dt).single()?;
        return Some((local_dt, true));
    }

    if val.ends_with('Z') && val.len() >= 16 {
        let clean = &val[..15];
        let naive = NaiveDateTime::parse_from_str(clean, "%Y%m%dT%H%M%S").ok()?;
        let utc_dt: DateTime<Utc> = Utc.from_utc_datetime(&naive);
        return Some((utc_dt.with_timezone(&Local), false));
    }

    if val.len() >= 15 {
        let clean = &val[..15];
        if let Ok(naive) = NaiveDateTime::parse_from_str(clean, "%Y%m%dT%H%M%S") {
            let local_dt = Local.from_local_datetime(&naive).single()?;
            return Some((local_dt, false));
        }
    }

    None
}

pub fn parse_ics_events(
    ics_text: &str,
    account: &CalendarAccount,
    from_date: NaiveDate,
    to_date: NaiveDate,
) -> Vec<CalendarEvent> {
    let lines = unfold_ics_lines(ics_text);
    let mut events = Vec::new();
    let mut in_event = false;

    let mut uid = String::new();
    let mut summary = String::new();
    let mut location: Option<String> = None;
    let mut dtstart: Option<String> = None;
    let mut dtend: Option<String> = None;

    for line in lines {
        if line == "BEGIN:VEVENT" {
            in_event = true;
            uid.clear();
            summary.clear();
            location = None;
            dtstart = None;
            dtend = None;
            continue;
        }
        if line == "END:VEVENT" {
            if in_event {
                if let Some(start_raw) = dtstart.as_deref() {
                    if let Some((start_dt, all_day)) = parse_ics_datetime(start_raw) {
                        let start_date = start_dt.date_naive();
                        if start_date >= from_date && start_date <= to_date {
                            let end_iso = dtend
                                .as_deref()
                                .and_then(parse_ics_datetime)
                                .map(|(dt, _)| dt.to_rfc3339())
                                .unwrap_or_else(|| {
                                    if all_day {
                                        start_date
                                            .and_time(NaiveTime::from_hms_opt(23, 59, 59).unwrap())
                                            .to_string()
                                    } else {
                                        (start_dt + Duration::hours(1)).to_rfc3339()
                                    }
                                });

                            let event_id = if uid.is_empty() {
                                format!("{}_{}", account.id, start_dt.timestamp())
                            } else {
                                format!("{}_{}", account.id, uid)
                            };

                            events.push(CalendarEvent {
                                id: event_id,
                                raw_event_id: None,
                                account_id: account.id.clone(),
                                account_email: account.email.clone(),
                                account_color: account.color.clone(),
                                title: if summary.is_empty() {
                                    "(Không có tiêu đề)".to_string()
                                } else {
                                    summary.clone()
                                },
                                start_iso: if all_day {
                                    format!("{}T00:00:00", start_date.format("%Y-%m-%d"))
                                } else {
                                    start_dt.to_rfc3339()
                                },
                                end_iso,
                                all_day,
                                location: location.clone(),
                            });
                        }
                    }
                }
            }
            in_event = false;
            continue;
        }

        if !in_event {
            continue;
        }

        if let Some((key_part, value)) = line.split_once(':') {
            let key = key_part.split(';').next().unwrap_or(key_part);
            match key {
                "UID" => uid = value.trim().to_string(),
                "SUMMARY" => summary = unescape_ics_text(value.trim()),
                "LOCATION" => {
                    let loc = unescape_ics_text(value.trim());
                    if !loc.is_empty() {
                        location = Some(loc);
                    }
                }
                "DTSTART" => dtstart = Some(value.trim().to_string()),
                "DTEND" => dtend = Some(value.trim().to_string()),
                _ => {}
            }
        }
    }

    events
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_ics_events_within_date_range() {
        let sample = "\
BEGIN:VCALENDAR\r\n\
VERSION:2.0\r\n\
BEGIN:VEVENT\r\n\
UID:evt-1\r\n\
DTSTART;TZID=Asia/Ho_Chi_Minh:20261213T093000\r\n\
DTEND;TZID=Asia/Ho_Chi_Minh:20261213T103000\r\n\
SUMMARY:Họp team GlassDo\\, tuần 50\r\n\
LOCATION:Google Meet\r\n\
END:VEVENT\r\n\
BEGIN:VEVENT\r\n\
UID:evt-allday\r\n\
DTSTART;VALUE=DATE:20261215\r\n\
SUMMARY:Deadline báo cáo\r\n\
END:VEVENT\r\n\
BEGIN:VEVENT\r\n\
UID:evt-old\r\n\
DTSTART:20261201T080000Z\r\n\
SUMMARY:Sự kiện cũ\r\n\
END:VEVENT\r\n\
END:VCALENDAR\r\n";

        let account = CalendarAccount {
            id: "acc1".to_string(),
            email: "nynus@gmail.com".to_string(),
            color: "#38BDF8".to_string(),
            kind: "ical_url".to_string(),
            ics_url: Some("https://example.com/cal.ics".to_string()),
            access_token: None,
            refresh_token: None,
            expires_at: None,
            enabled: true,
        };

        let from = NaiveDate::from_ymd_opt(2026, 12, 13).unwrap();
        let to = NaiveDate::from_ymd_opt(2026, 12, 20).unwrap();
        let events = parse_ics_events(sample, &account, from, to);

        assert_eq!(events.len(), 2);
        assert_eq!(events[0].title, "Họp team GlassDo, tuần 50");
        assert_eq!(events[0].location.as_deref(), Some("Google Meet"));
        assert!(!events[0].all_day);
        assert_eq!(events[1].title, "Deadline báo cáo");
        assert!(events[1].all_day);
    }
}
