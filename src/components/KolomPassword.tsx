"use client";

import { useState, type InputHTMLAttributes } from "react";

export default function KolomPassword(props: InputHTMLAttributes<HTMLInputElement> & { id: string }) {
  const [lihat, setLihat] = useState(false);
  return (
    <div className="relative">
      <input
        {...props}
        type={lihat ? "text" : "password"}
        className="min-h-11 w-full rounded-lg border border-gray-300 py-2 pl-3 pr-12 text-base focus:border-blue-500 sm:text-sm [&::-ms-reveal]:hidden"
      />
      <button
        type="button"
        aria-controls={props.id}
        aria-pressed={lihat}
        aria-label="Lihat password"
        title={lihat ? "Sembunyikan password" : "Lihat password"}
        onClick={() => setLihat(!lihat)}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-lg text-gray-500 hover:text-gray-800"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
          <path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z" />
          <circle cx="12" cy="12" r="3" />
          {lihat && <path d="M4 4l16 16" />}
        </svg>
      </button>
    </div>
  );
}
