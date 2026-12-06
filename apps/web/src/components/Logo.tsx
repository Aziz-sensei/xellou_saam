export function Logo({ size = 44 }: { size?: number }) {
  return (
    <span
      className="grid flex-none place-items-center rounded-[13px] bg-forest text-[#E9D7A8]"
      style={{ width: size, height: size }}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        style={{ width: size * 0.55, height: size * 0.55 }}
        aria-hidden
      >
        <path d="M12 3c4 3 6 6.5 6 10a6 6 0 0 1-12 0c0-3.5 2-7 6-10Z" />
        <path d="M12 9v9M9 13l3 2 3-2" />
      </svg>
    </span>
  );
}
