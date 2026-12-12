import { useEffect, useRef, useState, type ReactNode } from "react";
import { CheckIcon, ChevronRightIcon } from "./icons";

export type MenuEntry =
  | {
      kind?: "item";
      label: string;
      shortcut?: string;
      checked?: boolean;
      disabled?: boolean;
      pro?: boolean;
      onClick?: () => void;
      submenu?: MenuEntry[];
    }
  | { kind: "separator" }
  | { kind: "label"; label: string };

function MenuList({ items, onClose }: { items: MenuEntry[]; onClose: () => void }) {
  const [openSubmenu, setOpenSubmenu] = useState<number | null>(null);

  return (
    <div className="menu-popover" role="menu">
      {items.map((item, index) => {
        if (item.kind === "separator") return <div className="menu-separator" key={index} />;
        if (item.kind === "label")
          return (
            <div className="menu-section-label" key={index}>
              {item.label}
            </div>
          );

        const hasSubmenu = Boolean(item.submenu);
        return (
          <div
            key={index}
            role="menuitem"
            aria-disabled={item.disabled || undefined}
            className={`menu-item${item.disabled ? " disabled" : ""}${hasSubmenu ? " has-submenu" : ""}`}
            onMouseEnter={() => setOpenSubmenu(hasSubmenu ? index : null)}
            onClick={(event) => {
              event.stopPropagation();
              if (item.disabled) return;
              if (hasSubmenu) {
                setOpenSubmenu(index);
                return;
              }
              item.onClick?.();
              onClose();
            }}
          >
            <span className="menu-check">{item.checked ? <CheckIcon size={13} /> : null}</span>
            <span className="menu-text">{item.label}</span>
            {item.pro && <span className="pro-badge">PRO</span>}
            {item.shortcut && <span className="menu-shortcut">{item.shortcut}</span>}
            {hasSubmenu && (
              <span className="menu-arrow">
                <ChevronRightIcon size={13} />
              </span>
            )}
            {hasSubmenu && openSubmenu === index && (
              <div className="submenu-slot">
                <MenuList items={item.submenu!} onClose={onClose} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

type Props = {
  items: MenuEntry[];
  children: ReactNode;
  className?: string;
  triggerClassName?: string;
};

export default function MenuButton({ items, children, className = "", triggerClassName = "" }: Props) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!anchor.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className={`menu-anchor ${className}`} ref={anchor}>
      <button
        type="button"
        className={`menu-trigger ${triggerClassName}${open ? " open" : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {children}
      </button>
      {open && <MenuList items={items} onClose={() => setOpen(false)} />}
    </div>
  );
}
