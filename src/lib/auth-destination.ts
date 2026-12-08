const destinations: Record<string, string> = {
  dashboard: "Dashboard",
  study: "Solo Study",
  "session-summary": "Session summary",
  journal: "Journal",
  communities: "Communities",
  rooms: "Live Rooms",
  leaderboard: "Leaderboard",
  friends: "Study Buddies",
  profile: "Profile",
  notifications: "Notifications",
  settings: "Settings",
  paywall: "Plans",
  pricing: "Pricing",
  admin: "Admin",
}

export function authDestination(value: string | null) {
  const pathname = value?.split("?")[0] ?? ""
  const [, section, detail] = pathname.split("/")
  const label = Object.hasOwn(destinations, section) ? destinations[section] : null
  if (!value || !label || !/^\/[\w-]+(?:\/[\w.%~-]+)*$/.test(pathname) || /[\\#\r\n]/.test(value)) {
    return { path: "/dashboard", label: destinations.dashboard }
  }
  return { path: value, label: section === "communities" && detail ? "your selected community" : section === "rooms" && detail ? "your selected room" : label }
}
