import {
  Box,
  Cable,
  Cpu,
  Gpu,
  HardDrive,
  Headphones,
  Keyboard,
  Laptop,
  MemoryStick,
  Monitor,
  Mouse,
  Smartphone,
  Watch,
  type LucideProps,
} from "lucide-react";

function MousePadIcon({ size = 24, strokeWidth = 2, ...props }: LucideProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <rect x="2.5" y="4" width="19" height="16" rx="3" />
      <rect x="8.5" y="6" width="7" height="10" rx="3.5" />
      <path d="M12 6v3" />
    </svg>
  );
}

const icons = {
  laptop: Laptop,
  smartphone: Smartphone,
  monitor: Monitor,
  cpu: Cpu,
  gpu: Gpu,
  memory: MemoryStick,
  storage: HardDrive,
  headphones: Headphones,
  mouse: Mouse,
  cable: Cable,
  "mouse-pad": MousePadIcon,
  keyboard: Keyboard,
  watch: Watch,
  box: Box,
} as const;

export const categoryIconNames = Object.keys(icons) as (keyof typeof icons)[];

export function CategoryIcon({ name, ...props }: { name: string } & LucideProps) {
  const Icon = icons[name as keyof typeof icons] ?? Box;
  return <Icon aria-hidden {...props} />;
}
