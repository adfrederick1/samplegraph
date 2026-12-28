import type { ReactNode } from "react";

interface Props {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
  className?: string;
}

export function CollapsibleSection({
  title,
  open,
  onToggle,
  children,
  className = "hierarchy-dim-block",
}: Props) {
  return (
    <div className={className}>
      <button type="button" className="hierarchy-dim-toggle" onClick={onToggle}>
        {title} {open ? "-" : "+"}
      </button>
      {open ? children : null}
    </div>
  );
}