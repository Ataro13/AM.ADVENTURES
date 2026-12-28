import { useEffect, useRef, useState } from 'react';
import { CheckIcon } from '@am-adventure/ui-components';

export interface MenuItemDef {
  id: string;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  checked?: boolean;
  separator?: boolean;
}

export interface MenuDef {
  label: string;
  items: MenuItemDef[];
}

interface MenuBarProps {
  menus: MenuDef[];
  onAction(id: string): void;
}

/**
 * Classic desktop menu bar. Items are declarative ({@link MenuDef}); the
 * host app owns the action ids. Closes on outside click / Escape, switches
 * menus on hover while one is open — like a native desktop menu.
 */
export function MenuBar({ menus, onAction }: MenuBarProps) {
  const [openLabel, setOpenLabel] = useState<string | null>(null);
  const rootRef = useRef<HTMLElement>(null);

  useEffect(() => {
    function onPointerDown(event: MouseEvent): void {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpenLabel(null);
      }
    }
    function onKey(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        setOpenLabel(null);
      }
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  function handleItem(item: MenuItemDef): void {
    if (item.disabled || item.separator) {
      return;
    }
    setOpenLabel(null);
    onAction(item.id);
  }

  return (
    <nav className="menu-bar" ref={rootRef} aria-label="Main menu">
      <div className="menu-brand" aria-hidden="true">
        <span className="menu-brand__mark">AM</span>
        <span className="menu-brand__name">AM.ADVENTURE</span>
      </div>
      {menus.map((menu) => (
        <div className="menu" key={menu.label}>
          <button
            type="button"
            className={
              openLabel === menu.label ? 'menu__button menu__button--open' : 'menu__button'
            }
            onClick={() => setOpenLabel(openLabel === menu.label ? null : menu.label)}
            onMouseEnter={() => {
              if (openLabel !== null) {
                setOpenLabel(menu.label);
              }
            }}
            aria-haspopup="menu"
            aria-expanded={openLabel === menu.label}
          >
            {menu.label}
          </button>
          {openLabel === menu.label && (
            <div className="menu__dropdown" role="menu">
              {menu.items.map((item, index) =>
                item.separator ? (
                  <div className="menu__separator" key={`sep-${index}`} />
                ) : (
                  <button
                    type="button"
                    key={item.id}
                    role="menuitem"
                    className="menu__item"
                    disabled={item.disabled}
                    onClick={() => handleItem(item)}
                  >
                    <span className="menu__item-check">
                      {item.checked ? <CheckIcon width={13} height={13} /> : null}
                    </span>
                    <span className="menu__item-label">{item.label}</span>
                    {item.shortcut && <span className="menu__item-shortcut">{item.shortcut}</span>}
                  </button>
                ),
              )}
            </div>
          )}
        </div>
      ))}
    </nav>
  );
}
