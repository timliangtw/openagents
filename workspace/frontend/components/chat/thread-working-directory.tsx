'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { CornerLeftUp, Folder, FolderOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { workspaceApi } from '@/lib/api';
import { useT } from '@/lib/i18n';
import type { ChannelWorkingDirectories } from '@/lib/types';

export function ThreadWorkingDirectory({ channel, directory, canBrowse, onSaved }: {
  channel: string;
  directory: string;
  canBrowse: boolean;
  onSaved: (directory: string | null) => void;
}) {
  const t = useT();
  const [draft, setDraft] = useState(directory);
  const [saving, setSaving] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [browseFailed, setBrowseFailed] = useState(false);
  const [listing, setListing] = useState<ChannelWorkingDirectories | null>(null);
  const parent = listing?.parent;
  const next = draft.trim();

  async function browse(path?: string) {
    setLoadingFolders(true);
    setBrowseFailed(false);
    try {
      setListing(await workspaceApi.browseChannelWorkingDirectories(channel, path));
    } catch {
      setBrowseFailed(true);
    } finally {
      setLoadingFolders(false);
    }
  }

  async function save() {
    setSaving(true);
    try {
      await workspaceApi.updateChannelAccess(channel, { workingDirectory: next || null });
      onSaved(next || null);
      toast.success(t('threadSettings.workingDirectorySaved'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('threadSettings.workingDirectoryFailed'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={event => { event.preventDefault(); if (!browsing && !saving && next !== directory) void save(); }}>
      <Field>
        <FieldLabel htmlFor="thread-working-directory">{t('threadSettings.workingDirectory')}</FieldLabel>
        <div className="flex gap-2">
          <Input id="thread-working-directory" dir="ltr" className="h-8 min-w-0 font-mono text-sm"
            value={draft} disabled={saving} onChange={event => setDraft(event.target.value)}
            placeholder={t('threadSettings.runtimeDefault')} />
          {canBrowse && <Button size="sm" type="button" variant="outline" disabled={saving || loadingFolders}
            aria-controls={browsing ? 'channel-directory-browser' : undefined} aria-expanded={browsing}
            onClick={() => { setBrowsing(!browsing); if (!browsing && !listing) void browse(); }}>
            <FolderOpen data-icon="inline-start" />{t('threadSettings.workingDirectoryBrowse')}
          </Button>}
          <Button size="sm" type="submit" disabled={browsing || saving || next === directory}
            aria-label={t('threadSettings.workingDirectorySave')}>{t('common.save')}</Button>
        </div>
        {browsing && <div id="channel-directory-browser" className="overflow-hidden rounded-md border" aria-busy={loadingFolders}>
          {listing && <div className="break-all border-b bg-muted px-3 py-2 font-mono text-xs" dir="ltr">{listing.path}</div>}
          <div className="max-h-48 overflow-y-auto p-1">
            {loadingFolders && <p role="status" className="px-2 py-1 text-xs text-muted-foreground">{t('connect.nodePickerLoading')}</p>}
            {browseFailed && <p role="alert" className="px-2 py-1 text-xs text-destructive">{t('threadSettings.workingDirectoryBrowseFailed')}</p>}
            {parent && <Button type="button" size="sm" variant="ghost" disabled={loadingFolders}
              className="w-full justify-start" onClick={() => void browse(parent)}>
              <CornerLeftUp data-icon="inline-start" />{t('connect.nodePickerUp')}
            </Button>}
            {listing?.folders.map(folder => <Button type="button" key={folder.path} size="sm" variant="ghost"
              disabled={loadingFolders} className="w-full justify-start" onClick={() => void browse(folder.path)}>
              <Folder data-icon="inline-start" /><span className="truncate">{folder.name}</span>
            </Button>)}
            {listing?.folders.length === 0 && !loadingFolders && !browseFailed &&
              <p className="px-2 py-1 text-xs text-muted-foreground">{t('connect.nodePickerEmpty')}</p>}
          </div>
          <div className="flex justify-end gap-2 border-t px-2 py-1.5">
            <Button type="button" size="sm" variant="ghost" onClick={() => setBrowsing(false)}>{t('connect.nodeCancel')}</Button>
            {listing && <Button type="button" size="sm" disabled={loadingFolders}
              onClick={() => { setDraft(listing.path); setBrowsing(false); }}>{t('connect.nodePickerUseThis')}</Button>}
          </div>
        </div>}
        <FieldDescription>{t('threadSettings.workingDirectoryHint')}</FieldDescription>
      </Field>
    </form>
  );
}
