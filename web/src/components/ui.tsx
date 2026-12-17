import type { ButtonHTMLAttributes } from "react";

export const Cta = ({ className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button {...p} className={`min-h-12 rounded-xl bg-accent px-5 font-bold text-white hover:opacity-90 ${className}`} />
);
export const Line = ({ className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button {...p} className={`min-h-11 rounded-[10px] border border-line bg-surface px-4 font-semibold hover:bg-soft ${className}`} />
);
export const field = "mt-1 min-h-11 w-full rounded-[10px] border border-line bg-surface px-3";
