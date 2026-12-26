"use client";

import { useState, type InputHTMLAttributes } from "react";

export default function KolomPassword(props: InputHTMLAttributes<HTMLInputElement> & { id: string }) {
  const [lihat, setLihat] = useState(false);
  return (
    <div className="flex gap-2">
      <input
        {...props}
        type={lihat ? "text" : "password"}
        className="min-h-11 min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2 text-base focus:border-blue-500 sm:text-sm"
      />
      <button type="button" aria-controls={props.id} aria-pressed={lihat} aria-label="Lihat password" onClick={() => setLihat(!lihat)} className="ui-btn ui-btn-sekunder min-h-11">
        {lihat ? "Sembunyi" : "Lihat"}
      </button>
    </div>
  );
}
