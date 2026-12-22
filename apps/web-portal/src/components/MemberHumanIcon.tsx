'use client';

import React from 'react';

/**
 * Human avatar for a member: their uploaded photo when present, otherwise a
 * human bust image matching their gender (male/female), falling back to a
 * neutral person image when gender is not set.
 */
export default function MemberHumanIcon({
  gender,
  photoUrl,
  className = 'h-11 w-11',
}: {
  gender?: string | null;
  photoUrl?: string | null;
  className?: string;
}) {
  if (photoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={photoUrl} alt="" className={`${className} rounded-full object-cover ring-2 ring-white/20`} />
    );
  }
  const src =
    gender === 'FEMALE'
      ? '/portal/assets/icon-user-female.png'
      : gender === 'MALE'
        ? '/portal/assets/icon-user-male.png'
        : '/portal/assets/icon-manager.png';
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className={`${className} object-contain`} />
  );
}
