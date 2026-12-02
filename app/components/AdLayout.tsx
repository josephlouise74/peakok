import type { ReactNode } from "react";
import { SideAdRail } from "../../src/components/SideAdRail";

export function AdLayout({ children }: { children: ReactNode }) {
  return (
    <div className="ad-layout">
      <aside className="ad-rail ad-rail--left" aria-label="Left sponsored content">
        <SideAdRail />
      </aside>
      <div className="ad-layout__content">{children}</div>
      <aside className="ad-rail ad-rail--right" aria-label="Right sponsored content">
        <SideAdRail />
      </aside>
    </div>
  );
}
