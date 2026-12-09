import { createContext } from 'react';

export const FacilityListJumpSlot = createContext<HTMLDivElement | null>(null);

export default function FacilityListJump({ entranceOnly = false }: { entranceOnly?: boolean }) {
  return <button type="button" className="min-h-11 shrink-0 rounded-lg border border-blue-200 bg-white px-2 text-xs font-semibold" onClick={event => {
    const heading = event.currentTarget.closest('.bus-stop-drawer')?.querySelector<HTMLElement>('#baked-facilities-title');
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: 'start' });
  }}>{entranceOnly ? '入口経路へ' : '施設候補へ'} <span aria-hidden="true">↓</span></button>;
}
