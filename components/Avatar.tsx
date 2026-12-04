"use client";

import { useState } from "react";
import { avatarUrl } from "@/lib/data/avatar";
import { useStore } from "@/lib/data/store";

/** The user's profile photo, or initials on the brand gradient. */
export function Avatar({ size = 40, ring = false }: { size?: number; ring?: boolean }) {
  const { photo, data } = useStore();
  const [broken, setBroken] = useState<string | null>(null);
  const src = photo.dataUrl ?? (photo.id ? avatarUrl(photo.id) : undefined);
  const name = data.profile.name.trim();
  const initials = name ? name.split(/\s+/).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") : "Z";
  const show = src && broken !== src;
  return (
    <div
      className="avatar"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.38,
        padding: ring ? Math.max(2, size * 0.035) : 0,
      }}
    >
      <div className="avatar-in">
        {show ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={name ? `${name}'s profile photo` : "Profile photo"} onError={() => setBroken(src!)} />
        ) : (
          <span>{initials}</span>
        )}
      </div>
    </div>
  );
}
