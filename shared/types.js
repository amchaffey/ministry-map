export const TIERS = {
  dgroup:    { label: "D-Group",   order: 0 },
  invest:    { label: "Invest",    desc: "Committed attenders", order: 1 },
  involve:   { label: "Involve",   desc: "Have attended",       order: 2 },
  invite:    { label: "Invite",    desc: "Want to invite",      order: 3 },
  intercede: { label: "Intercede", desc: "Praying for",         order: 4 },
};

export const CONN_COLORS = [
  "#c0bbb4", // 0 connections
  "#82b5a0", // 1
  "#4a9e6e", // 2
  "#d4a03a", // 3
  "#cf6a3a", // 4
  "#c94545", // 5+
];

export const connColor = (n) =>
  CONN_COLORS[Math.min(n, CONN_COLORS.length - 1)];
