'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { workspaceApi } from '@/lib/api';
import { useT } from '@/lib/i18n';

export function ThreadWorkingDirectory({ channel, directory, onSaved }: {
  channel: string;
  directory: string;
  onSaved: (directory: string | null) => void;
}) {
  const t = useT();
  const [draft, setDraft] = useState(directory);
  const [saving, setSaving] = useState(false);
  const next = draft.trim();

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
    <form onSubmit={event => { event.preventDefault(); if (!saving && next !== directory) void save(); }}>
      <Field>
        <FieldLabel htmlFor="thread-working-directory">{t('threadSettings.workingDirectory')}</FieldLabel>
        <div className="flex gap-2">
          <Input id="thread-working-directory" dir="ltr" className="h-8 min-w-0 font-mono text-sm"
            value={draft} disabled={saving} onChange={event => setDraft(event.target.value)}
            placeholder={t('threadSettings.runtimeDefault')} />
          <Button size="sm" type="submit" disabled={saving || next === directory}
            aria-label={t('threadSettings.workingDirectorySave')}>{t('common.save')}</Button>
        </div>
        <FieldDescription>{t('threadSettings.workingDirectoryHint')}</FieldDescription>
      </Field>
    </form>
  );
}
