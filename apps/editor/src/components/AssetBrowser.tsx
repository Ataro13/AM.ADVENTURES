import { useMemo, useRef, useState } from 'react';
import { Button, FolderOpenIcon, XIcon } from '@am-adventure/ui-components';
import { ASSET_KINDS, formatByteSize } from '@am-adventure/asset-system';
import type { AssetKind } from '@am-adventure/asset-system';
import { countAssetUsage } from '@am-adventure/project-system';
import type { Project } from '@am-adventure/project-system';
import { useEditorStore } from '../store/editorStore.js';

/**
 * Asset Browser (Block 2): searchable registry of project.assets with
 * previews, usage counts, missing badges, import and embedded backfill.
 * Assets still in use by embedded slots cannot be removed from here.
 */

const MAX_IMPORT_BYTES = 15 * 1024 * 1024;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file'));
    reader.readAsDataURL(file);
  });
}

export function AssetBrowser({ project, onClose }: { project: Project; onClose: () => void }) {
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | AssetKind>('all');
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return project.assets.filter((asset) => {
      if (kindFilter !== 'all' && asset.kind !== kindFilter) return false;
      if (!needle) return true;
      const haystack = [asset.name, asset.hash, asset.mimeType, ...asset.tags]
        .join(' ')
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [project.assets, search, kindFilter]);

  const usageById = useMemo(() => {
    const map = new Map<string, number>();
    for (const asset of project.assets) {
      map.set(asset.id, countAssetUsage(project, asset));
    }
    return map;
  }, [project]);

  const missingCount = project.assets.filter((a) => a.dataUrl === null).length;

  const handleImport = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    setError('');
    if (file.size > MAX_IMPORT_BYTES) {
      setError(`"${file.name}" is ${formatByteSize(file.size)} — import limit is 15 MB.`);
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      useEditorStore.getState().importAsset({ name: file.name, dataUrl });
    } catch {
      setError(`Could not read "${file.name}".`);
    }
  };

  return (
    <div className="asset-browser__backdrop" role="presentation">
      <div className="asset-browser" role="dialog" aria-label="Asset Browser">
        <div className="asset-browser__header">
          <span className="asset-browser__title">
            <FolderOpenIcon width={15} height={15} /> Asset Browser — {project.assets.length}{' '}
            registered{missingCount > 0 ? ` · ${missingCount} missing` : ''}
          </span>
          <span className="asset-browser__header-actions">
            <Button
              small
              variant="ghost"
              onClick={() => useEditorStore.getState().registerEmbeddedAssets()}
              title="Register every embedded payload (backgrounds, sheets, icons…) not yet in the registry"
            >
              Register embedded
            </Button>
            <Button
              small
              onClick={() => fileRef.current?.click()}
              title="Import a file into the asset registry (image, audio, font, video)"
            >
              Import file…
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*,audio/*,font/*,video/*,.woff,.woff2,.ttf,.otf"
              style={{ display: 'none' }}
              aria-label="Import asset file"
              onChange={(event) => {
                void handleImport(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
            <button
              type="button"
              className="asset-browser__close"
              onClick={onClose}
              aria-label="Close asset browser"
              title="Close"
            >
              <XIcon width={14} height={14} />
            </button>
          </span>
        </div>
        <div className="asset-browser__toolbar">
          <label className="asset-browser__search">
            Search
            <input
              type="search"
              value={search}
              placeholder="Name, tag or hash…"
              aria-label="Search assets"
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <label className="asset-browser__kind">
            Kind
            <select
              value={kindFilter}
              aria-label="Filter by asset kind"
              onChange={(event) => setKindFilter(event.target.value as 'all' | AssetKind)}
            >
              <option value="all">All kinds</option>
              {ASSET_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {kind}
                </option>
              ))}
            </select>
          </label>
        </div>
        {error ? (
          <p className="asset-browser__error" role="alert">
            {error}
          </p>
        ) : null}
        {visible.length === 0 ? (
          <p className="asset-browser__empty">
            No assets match. Import a file or use “Register embedded” to mirror the payloads already
            used by backgrounds, characters and items.
          </p>
        ) : (
          <ul className="asset-browser__list">
            {visible.map((asset) => {
              const usage = usageById.get(asset.id) ?? 0;
              const missing = asset.dataUrl === null;
              return (
                <li key={asset.id} className="asset-browser__row">
                  {asset.kind === 'image' && asset.dataUrl ? (
                    <img
                      className="asset-browser__thumb"
                      src={asset.dataUrl}
                      alt=""
                      width={40}
                      height={40}
                    />
                  ) : (
                    <span className="asset-browser__thumb asset-browser__thumb--kind">
                      {asset.kind.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <span className="asset-browser__main">
                    <input
                      className="asset-browser__name"
                      defaultValue={asset.name}
                      aria-label={`Asset name ${asset.name}`}
                      onBlur={(event) =>
                        useEditorStore.getState().renameAsset(asset.id, event.target.value)
                      }
                    />
                    <span className="asset-browser__meta">
                      {asset.kind} · {asset.mimeType} · {formatByteSize(asset.sizeBytes)}
                      {asset.hash ? ` · #${asset.hash.slice(0, 8)}` : ''}
                      {asset.width && asset.height ? ` · ${asset.width}×${asset.height}` : ''}
                      {' · '}
                      {missing ? (
                        <span className="asset-browser__missing">missing — relink needed</span>
                      ) : (
                        <>
                          used by {usage} slot{usage === 1 ? '' : 's'}
                        </>
                      )}
                      {asset.tags.length > 0 ? ` · ${asset.tags.join(', ')}` : ''}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="asset-browser__remove"
                    disabled={usage > 0}
                    title={
                      usage > 0 ? `Still used by ${usage} embedded slot(s)` : 'Remove from registry'
                    }
                    aria-label={`Remove asset ${asset.name}`}
                    onClick={() => useEditorStore.getState().removeAsset(asset.id)}
                  >
                    Remove
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
