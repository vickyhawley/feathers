type NamedFeatherProps = { className?: string; englishName: string; arabicName: string };

const VANE =
  'M50 96C120 22 330 6 540 14C660 20 740 58 762 102C700 158 560 186 400 184C230 182 110 150 50 96Z';

/** The feather used in the angel's wings, carrying the first name on the list. */
export default function NamedFeather({ className, englishName, arabicName }: NamedFeatherProps) {
  const longestName = Math.max(englishName.length, arabicName.length);
  return (
    <svg
      className={className}
      viewBox="0 0 520 720"
      role="img"
      aria-label={`A white feather with the name ${englishName}`}
    >
      <defs>
        <linearGradient id="vane-shade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#cdd3de" />
          <stop offset="0.25" stopColor="#f4f5f8" />
          <stop offset="0.55" stopColor="#fff" />
          <stop offset="1" stopColor="#bcc4d2" />
        </linearGradient>
      </defs>
      <g transform="translate(20 690) rotate(-56) translate(0 -96)">
        <path d={VANE} fill="url(#vane-shade)" />
        <path d="M4 96Q400 90 740 100" fill="none" stroke="#a3acbf" strokeWidth="2.5" />
        <g fill="#1b2030" fontSize={Math.min(38, 1080 / longestName)} fontWeight="600" textAnchor="middle">
          <text x="425" y="76">{englishName}</text>
          <text x="425" y="140" lang="ar" direction="rtl">{arabicName}</text>
        </g>
      </g>
    </svg>
  );
}
