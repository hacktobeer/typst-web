import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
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

function MenuList({ items, onClose, autoFocus = false }: { items: MenuEntry[]; onClose: () => void; autoFocus?: boolean }) {
  const [openSubmenu, setOpenSubmenu] = useState<number | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!autoFocus) return;
    const first = menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])');
    first?.focus();
  }, [autoFocus]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const menuItems = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? [],
    );
    if (menuItems.length === 0) return;
    const current = menuItems.indexOf(document.activeElement as HTMLElement);

    if (event.key === "ArrowDown") {
      event.preventDefault();
      event.stopPropagation();
      menuItems[(current + 1) % menuItems.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      menuItems[(current - 1 + menuItems.length) % menuItems.length]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      event.stopPropagation();
      menuItems[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      event.stopPropagation();
      menuItems[menuItems.length - 1]?.focus();
    } else if (event.key === "Enter" || event.key === " ") {
      const active = document.activeElement as HTMLElement | null;
      if (active?.getAttribute("role") === "menuitem") {
        event.preventDefault();
        event.stopPropagation();
        active.click();
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  };

  return (
    <div className="menu-popover" role="menu" ref={menuRef} onKeyDown={onKeyDown}>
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
            tabIndex={-1}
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
      {open && <MenuList items={items} onClose={() => setOpen(false)} autoFocus />}
    </div>
  );
}
