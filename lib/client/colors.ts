export const LANE_COLORS: Record<string, string> = {
  L1: "#00e5ff",
  L2: "#ff4fd8",
  L3: "#ffe600",
  L4: "#9d7bff",
  AUTO: "#ff8a00",
};

export const laneColor = (id: string) => LANE_COLORS[id] ?? "#ffffff";
