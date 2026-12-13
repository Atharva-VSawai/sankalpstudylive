"use client"

import Image from "next/image"
import { cn } from "@/lib/utils"

export type LogoVariant = "full" | "compact" | "icon"

export function BrandLogo({
  className,
  withText = true,
  variant,
  size = 36,
}: {
  className?: string
  withText?: boolean
  variant?: LogoVariant
  size?: number
}) {
  const showText = variant ? variant !== "icon" : withText
  const height = variant === "compact" ? Math.round(size * .9) : size
  const width = Math.round(height * 3.4)

  return (
    <span
      className={cn("inline-flex items-center gap-2 select-none", className)}
      aria-label="Sankalp Study Live"
      role="img"
    >
      {showText ? (
        <>
          <Image src="/branding/logo-full-light.svg" alt="" width={width} height={height} unoptimized className="shrink-0 dark:hidden" />
          <Image src="/branding/logo-full-dark.svg" alt="" width={width} height={height} unoptimized className="hidden shrink-0 dark:block" />
        </>
      ) : (
        <Image
          src="/logo.svg"
          alt=""
          width={size}
          height={size}
          unoptimized
          className="shrink-0"
          style={{ width: size, height: size }}
        />
      )}
    </span>
  )
}

// ── Backward-compatible re-export ──
export function Logo({ className, withText = true, size = 36 }: { className?: string; withText?: boolean; size?: number }) {
  return <BrandLogo className={className} withText={withText} size={size} />
}
