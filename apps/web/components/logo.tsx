export function Logo({ light = true, compact = false }: { light?: boolean; compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="7" fill="#2563EB" />
        <path d="M8 9h4.2l3.8 10.2L19.8 9H24l-6.1 14h-3.8L8 9z" fill="#fff" />
      </svg>
      {!compact && <span className={`text-[15px] font-semibold tracking-[0.18em] ${light ? 'text-white' : 'text-navy'}`}>VELTRIS</span>}
    </div>
  );
}
