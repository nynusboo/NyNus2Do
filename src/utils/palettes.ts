import type { Priority, TaskPalette, TodoItem } from "../types";

export const TASK_PALETTES: Record<
  TaskPalette,
  {
    label: string;
    colors: string[];
    byPriority: Record<Priority, string>;
  }
> = {
  warm: {
    label: "Gam nóng",
    colors: ["#D9A441", "#E07A5F", "#D96B52", "#E6B85C", "#C97B63", "#B86B4B"],
    byPriority: {
      high: "#E07A5F",
      medium: "#D9A441",
      low: "#E6B85C",
    },
  },
  sunset: {
    label: "Hoàng hôn",
    colors: ["#F28C52", "#E56B6F", "#D9A441", "#C85A53", "#E89973", "#B56576"],
    byPriority: {
      high: "#E56B6F",
      medium: "#F28C52",
      low: "#D9A441",
    },
  },
  earth: {
    label: "Thiên nhiên",
    colors: ["#D9A441", "#E07A5F", "#84A98C", "#C89B6E", "#A3B18A", "#B5838D"],
    byPriority: {
      high: "#E07A5F",
      medium: "#D9A441",
      low: "#84A98C",
    },
  },
  pastel: {
    label: "Dịu nhẹ",
    colors: ["#E9C46A", "#F4A261", "#E76F51", "#8AB17D", "#8ECAE6", "#CDB4DB"],
    byPriority: {
      high: "#E76F51",
      medium: "#F4A261",
      low: "#8AB17D",
    },
  },
};

export function resolveTodoColor(todo: TodoItem, paletteKey: TaskPalette): string {
  if (todo.color && todo.color.trim().length > 0) {
    return todo.color;
  }
  const palette = TASK_PALETTES[paletteKey] ?? TASK_PALETTES.warm;
  if (palette.colors.length === 0) return "#D9A441";
  let hash = 0;
  for (let i = 0; i < todo.id.length; i++) {
    hash = (hash * 31 + todo.id.charCodeAt(i)) >>> 0;
  }
  return palette.colors[hash % palette.colors.length];
}
