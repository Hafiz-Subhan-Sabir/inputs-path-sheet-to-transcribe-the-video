import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors",
  {
    variants: {
      variant: {
        default: "border-[#00c8ff]/40 bg-[#00c8ff]/10 text-[#00c8ff]",
        secondary: "border-[#ff2bd6]/40 bg-[#ff2bd6]/10 text-[#ff2bd6]",
        warning: "border-[#ff2244]/45 bg-[#ff2244]/10 text-[#ff2244]",
        online: "border-[#00c8ff]/40 bg-[#00c8ff]/10 text-[#00c8ff]",
        local: "border-[#b84dff]/40 bg-[#b84dff]/10 text-[#b84dff]",
        success: "border-[#00ff88]/45 bg-[#00ff88]/10 text-[#00ff88]",
        pending: "border-[#ffd000]/40 bg-[#ffd000]/10 text-[#ffd000]",
        activity: "border-[#00fff5]/50 bg-[#00fff5]/10 text-[#00fff5] animate-pulse-glow",
      },
    },
    defaultVariants: { variant: "default" },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
