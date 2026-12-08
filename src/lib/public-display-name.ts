export function publicDisplayName(value: string | null | undefined, fallback = "Student"): string {
  const name = value?.trim()
  return name && !/\S+@\S+/.test(name) ? name : fallback
}
