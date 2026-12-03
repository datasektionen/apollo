import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Globe,
  Loader2,
  Plus,
  Search,
  Shield,
  User,
  Users,
  X,
} from 'lucide-react';
import '../styles/player-theme.css';
import { fetchResourceAccess, patchResourceAccess } from '../lib/serverApi';
import { AccessTypeInfoButton, GrantRulesTable } from './GrantRulesTable';
import { useGrantForm } from './useGrantForm';
import { ALL_SCOPE_VALUE } from './grantAccess';

const READER_PERMISSIONS = ['show_reader', 'project_reader', 'track_reader'];
const NON_READER_PERMISSIONS = [
  'show_manager',
  'show_creator',
  'project_manager',
  'project_creator',
  'track_manager',
  'track_creator',
];

function userInitials(name, username) {
  const source = String(name || username || '?').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

function levelBadgeClass(levelKey) {
  if (levelKey === 'admin' || levelKey === 'show_manager' || levelKey === 'project_manager') {
    return 'border-[var(--player-accent-border)] bg-[var(--player-accent-soft)] text-[var(--player-accent-text)]';
  }
  return 'border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] text-[var(--player-text-secondary)]';
}

function QuickAddAccessBar({
  catalog,
  actor,
  lockedScope,
  disabled,
  onStageAdd,
}) {
  const [principalKey, setPrincipalKey] = useState('');
  const [principalSearch, setPrincipalSearch] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);

  const principalOptions = useMemo(() => {
    const roles = (catalog?.roles || []).map((role) => ({
      key: `role:${role.id}`,
      type: 'role',
      id: role.id,
      systemKey: role.systemKey || null,
      label: role.name,
      sublabel: `${role.memberCount} member${role.memberCount === 1 ? '' : 's'}`,
    }));
    const users = (catalog?.users || []).map((user) => ({
      key: `user:${user.id}`,
      type: 'user',
      id: user.id,
      systemKey: null,
      label: user.displayName || user.username,
      sublabel: `@${user.username}`,
    }));
    return [...roles, ...users];
  }, [catalog]);

  const selectedPrincipal = useMemo(
    () => principalOptions.find((opt) => opt.key === principalKey) || null,
    [principalKey, principalOptions]
  );

  const filteredPrincipals = useMemo(() => {
    const q = principalSearch.trim().toLowerCase();
    if (!q) return principalOptions.slice(0, 30);
    return principalOptions
      .filter((opt) => opt.label.toLowerCase().includes(q) || opt.sublabel.toLowerCase().includes(q))
      .slice(0, 30);
  }, [principalOptions, principalSearch]);

  const excludedPermissions = useMemo(() => {
    if (selectedPrincipal?.type === 'role' && selectedPrincipal?.systemKey === 'default_user' && !actor?.isAdmin) {
      return NON_READER_PERMISSIONS;
    }
    return [];
  }, [actor?.isAdmin, selectedPrincipal]);

  const form = useGrantForm({
    catalog,
    excludedPermissions,
    lockedScope,
  });

  const handleAdd = () => {
    if (!selectedPrincipal || !form.canSubmit) return;
    const payload = form.buildPayload();
    onStageAdd({
      principalType: selectedPrincipal.type,
      principalId: selectedPrincipal.id,
      principalLabel: selectedPrincipal.label,
      payload,
    });
    setPrincipalKey('');
    setPrincipalSearch('');
    setPickerOpen(false);
    form.reset();
  };

  return (
    <div className="rounded-xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface-subtle)] p-3.5">
      <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--player-eyebrow)]">
        Grant access
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1.35fr_1fr_auto] items-start">
        <div className="relative">
          <div className="relative">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--player-text-muted)]" />
            <input
              type="text"
              value={selectedPrincipal ? `${selectedPrincipal.label} (${selectedPrincipal.type === 'role' ? 'Role' : selectedPrincipal.sublabel})` : principalSearch}
              onFocus={() => setPickerOpen(true)}
              onChange={(event) => {
                if (selectedPrincipal) setPrincipalKey('');
                setPrincipalSearch(event.target.value);
                setPickerOpen(true);
              }}
              placeholder="Search user or role…"
              disabled={disabled}
              className="h-9 w-full rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-canvas)] pl-8 pr-8 text-xs text-[var(--player-text-primary)] placeholder:text-[var(--player-text-muted)] focus:border-[var(--player-accent-border)] focus:outline-none"
            />
            {(selectedPrincipal || principalSearch) ? (
              <button
                type="button"
                aria-label="Clear selection"
                onClick={() => {
                  setPrincipalKey('');
                  setPrincipalSearch('');
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--player-text-muted)] hover:text-[var(--player-text-primary)]"
              >
                <X size={13} />
              </button>
            ) : null}
          </div>
          {pickerOpen && !selectedPrincipal ? (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setPickerOpen(false)} />
              <div className="player-menu absolute left-0 right-0 top-full z-20 mt-1.5 max-h-56 overflow-y-auto rounded-xl p-1">
                {filteredPrincipals.length ? filteredPrincipals.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      setPrincipalKey(opt.key);
                      setPrincipalSearch('');
                      setPickerOpen(false);
                    }}
                    className="player-menu-item flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {opt.type === 'role'
                        ? <Shield size={13} className="shrink-0 text-[var(--player-accent-text)]" />
                        : <User size={13} className="shrink-0 text-[var(--player-text-muted)]" />}
                      <span className="truncate font-medium text-[var(--player-text-primary)]">{opt.label}</span>
                    </span>
                    <span className="shrink-0 text-[11px] text-[var(--player-text-muted)]">{opt.sublabel}</span>
                  </button>
                )) : (
                  <div className="px-3 py-3 text-center text-xs text-[var(--player-text-muted)]">
                    No matching users or roles
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>

        <select
          value={form.permissionKey}
          disabled={disabled}
          onChange={(event) => form.applyPermissionDefaults(event.target.value)}
          aria-label="Access type"
          className="h-9 w-full rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-canvas)] px-2.5 text-xs text-[var(--player-text-primary)] focus:border-[var(--player-accent-border)] focus:outline-none"
        >
          {form.permissionOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          disabled={disabled || !selectedPrincipal || !form.canSubmit}
          onClick={handleAdd}
          className="player-play-cta inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Plus size={14} />
          <span>Add</span>
        </button>
      </div>

      {/* Optional scope refinements (Musical Number in show view, Group, Part, Track) */}
      {(form.hasProjectScope && !lockedScope?.projectId) || form.hasGroupScope || form.hasPartScope || form.hasTrackScope ? (
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {form.hasProjectScope && !lockedScope?.projectId ? (
            <select
              value={form.scopeProjectId}
              disabled={disabled}
              onChange={(event) => form.setScopeProjectId(event.target.value)}
              aria-label="Musical number"
              className="h-8 w-full rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-canvas)] px-2 text-xs text-[var(--player-text-secondary)] focus:border-[var(--player-accent-border)] focus:outline-none"
            >
              <option value={ALL_SCOPE_VALUE}>All numbers</option>
              {form.projectOptions.map((project) => (
                <option key={project.id} value={project.id}>
                  {`${project.musicalNumber ? `${project.musicalNumber} - ` : ''}${project.name}`}
                </option>
              ))}
            </select>
          ) : null}
          {form.hasGroupScope ? (
            <select
              value={form.groupScopeValue}
              disabled={disabled || form.isLyricsTrackScope}
              onChange={(event) => form.setGroupScopeValue(event.target.value)}
              aria-label="Group filter"
              className="h-8 w-full rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-canvas)] px-2 text-xs text-[var(--player-text-secondary)] focus:border-[var(--player-accent-border)] focus:outline-none disabled:opacity-45"
            >
              <option value={ALL_SCOPE_VALUE}>All groups</option>
              {form.groupOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          ) : null}
          {form.hasPartScope ? (
            <select
              value={form.partScopeValue}
              disabled={disabled || form.isLyricsTrackScope}
              onChange={(event) => form.setPartScopeValue(event.target.value)}
              aria-label="Part filter"
              className="h-8 w-full rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-canvas)] px-2 text-xs text-[var(--player-text-secondary)] focus:border-[var(--player-accent-border)] focus:outline-none disabled:opacity-45"
            >
              <option value={ALL_SCOPE_VALUE}>All parts</option>
              {form.partOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          ) : null}
          {form.hasTrackScope && (lockedScope?.projectId || form.scopeProjectId !== ALL_SCOPE_VALUE) ? (
            <select
              value={form.scopeTrackId}
              disabled={disabled}
              onChange={(event) => form.setScopeTrackId(event.target.value)}
              aria-label="Track filter"
              className="h-8 w-full rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-canvas)] px-2 text-xs text-[var(--player-text-secondary)] focus:border-[var(--player-accent-border)] focus:outline-none"
            >
              <option value={ALL_SCOPE_VALUE}>All tracks</option>
              {form.trackOptions.map((track) => (
                <option key={track.id} value={track.id}>{track.name}</option>
              ))}
            </select>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export default function ResourceAccessModal({
  isOpen,
  resourceType,
  resourceId,
  resourceTitle = '',
  session,
  onClose,
  onSwitchToShowAccess = null,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('users'); // 'users' | 'roles' | 'direct'
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState(() => new Set());

  // Staged batch mutations (applied atomically via PATCH /api/access/:type/:id)
  const [stagedAdds, setStagedAdds] = useState([]); // { tempId, principalType, principalId, payload }
  const [stagedUpdates, setStagedUpdates] = useState({}); // grantId -> payload
  const [stagedRemovals, setStagedRemovals] = useState(() => new Set()); // Set<grantId>

  const resetStaged = useCallback(() => {
    setStagedAdds([]);
    setStagedUpdates({});
    setStagedRemovals(new Set());
  }, []);

  const loadListing = useCallback(async () => {
    if (!isOpen || !resourceType || !resourceId || !session) return;
    setLoading(true);
    setError('');
    try {
      const payload = await fetchResourceAccess(resourceType, resourceId, session);
      setData(payload);
      resetStaged();
    } catch (err) {
      setError(err?.message || 'Failed to load access permissions');
    } finally {
      setLoading(false);
    }
  }, [isOpen, resourceId, resourceType, resetStaged, session]);

  useEffect(() => {
    if (isOpen) {
      setActiveTab('users');
      setSearchQuery('');
      setExpandedIds(new Set());
      void loadListing();
    } else {
      resetStaged();
      setError('');
    }
  }, [isOpen, loadListing, resetStaged]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !saving) onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, saving]);

  const lockedScope = useMemo(() => {
    if (!data?.resource) return null;
    return {
      showId: data.resource.showId || (data.resource.kind === 'show' ? data.resource.id : null),
      showName: data.resource.showName || (data.resource.kind === 'show' ? data.resource.name : ''),
      projectId: data.resource.kind === 'project' ? data.resource.id : null,
      projectName: data.resource.kind === 'project'
        ? `${data.resource.musicalNumber ? `${data.resource.musicalNumber} - ` : ''}${data.resource.name}`
        : '',
    };
  }, [data?.resource]);

  const permissionLabelByKey = useMemo(
    () => new Map((data?.catalog?.permissions || []).map((opt) => [opt.value, opt.label])),
    [data?.catalog?.permissions]
  );

  const pendingChangeCount = stagedAdds.length + Object.keys(stagedUpdates).length + stagedRemovals.size;

  const mergePrincipalGrants = useCallback((principalType, principalId, baseGrants = []) => {
    const merged = [];
    for (const grant of baseGrants) {
      if (stagedRemovals.has(grant.id)) continue;
      const update = stagedUpdates[grant.id];
      if (update) {
        merged.push({
          ...grant,
          ...update,
          permissionLabel: permissionLabelByKey.get(update.permissionKey) || update.permissionKey,
        });
      } else {
        merged.push(grant);
      }
    }
    for (const add of stagedAdds) {
      if (add.principalType === principalType && String(add.principalId) === String(principalId)) {
        merged.push({
          id: add.tempId,
          ...add.payload,
          permissionLabel: permissionLabelByKey.get(add.payload.permissionKey) || add.payload.permissionKey,
          sourceType: 'direct',
          editable: true,
        });
      }
    }
    return merged;
  }, [permissionLabelByKey, stagedAdds, stagedRemovals, stagedUpdates]);

  const handleStageAdd = useCallback(({ principalType, principalId, payload }) => {
    const tempId = `temp:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`;
    setStagedAdds((prev) => [...prev, { tempId, principalType, principalId: String(principalId), payload }]);
    const expandKey = `${principalType}:${principalId}`;
    setExpandedIds((prev) => new Set([...prev, expandKey]));
    setError('');
  }, []);

  const handleStageAddDefaultForPrincipal = useCallback((principalType, principalId, isDefaultUserRole = false) => {
    const perms = data?.catalog?.permissions || [];
    const defaultPerm = isDefaultUserRole && !data?.actor?.isAdmin
      ? (perms.find((p) => READER_PERMISSIONS.includes(p.value))?.value || 'project_reader')
      : (perms.find((p) => p.value === 'track_reader')?.value || perms[0]?.value || 'project_reader');
    const payload = {
      permissionKey: defaultPerm,
      scopeType: lockedScope?.projectId ? 'project' : 'show',
      scopeShowId: lockedScope?.showId || null,
      scopeProjectId: lockedScope?.projectId || null,
      scopeTrackId: null,
      scopeNameValue: null,
      scopeGroupNameValue: null,
      scopePartNameValue: null,
    };
    const tempId = `temp:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`;
    setStagedAdds((prev) => [...prev, { tempId, principalType, principalId: String(principalId), payload }]);
    return tempId;
  }, [data?.actor?.isAdmin, data?.catalog?.permissions, lockedScope]);

  const handleStageChange = useCallback((updated) => {
    if (!updated?.id) return;
    if (String(updated.id).startsWith('temp:')) {
      setStagedAdds((prev) => prev.map((entry) => (
        entry.tempId === updated.id ? { ...entry, payload: { ...entry.payload, ...updated } } : entry
      )));
    } else {
      setStagedUpdates((prev) => ({ ...prev, [updated.id]: updated }));
    }
    setError('');
  }, []);

  const handleStageRemove = useCallback((grant) => {
    if (!grant?.id) return;
    if (String(grant.id).startsWith('temp:')) {
      setStagedAdds((prev) => prev.filter((entry) => entry.tempId !== grant.id));
    } else {
      setStagedRemovals((prev) => new Set([...prev, grant.id]));
      setStagedUpdates((prev) => {
        if (!(grant.id in prev)) return prev;
        const next = { ...prev };
        delete next[grant.id];
        return next;
      });
    }
    setError('');
  }, []);

  const handleSave = async () => {
    if (!pendingChangeCount || saving) return;
    setSaving(true);
    setError('');
    try {
      const payload = await patchResourceAccess(resourceType, resourceId, {
        remove: Array.from(stagedRemovals),
        update: Object.entries(stagedUpdates).map(([grantId, fields]) => ({ grantId, ...fields })),
        add: stagedAdds.map(({ principalType, principalId, payload: fields }) => ({
          principalType,
          principalId,
          ...fields,
        })),
      }, session);
      setData(payload);
      resetStaged();
    } catch (err) {
      setError(err?.message || 'Failed to save access changes');
    } finally {
      setSaving(false);
    }
  };

  const toggleExpanded = (key) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // Combine server rows with any newly staged principals so newly added roles/users appear immediately!
  const effectiveUsersList = useMemo(() => {
    const base = data?.effectiveUsers || [];
    const byId = new Map(base.map((u) => [String(u.userId), u]));
    const catalogUserById = new Map((data?.catalog?.users || []).map((u) => [String(u.id), u]));
    for (const add of stagedAdds) {
      if (add.principalType === 'user' && !byId.has(String(add.principalId))) {
        const u = catalogUserById.get(String(add.principalId));
        byId.set(String(add.principalId), {
          userId: String(add.principalId),
          username: u?.username || 'user',
          displayName: u?.displayName || u?.username || 'User',
          isAdmin: false,
          levelKey: 'pending',
          levelLabel: 'Pending save',
          levelRank: 50,
          sources: [{ kind: 'direct', label: 'New rule' }],
          directGrants: [],
          allGrants: [],
        });
      }
    }
    const q = searchQuery.trim().toLowerCase();
    return Array.from(byId.values()).filter((u) => {
      if (!q) return true;
      return (
        (u.displayName || '').toLowerCase().includes(q)
        || (u.username || '').toLowerCase().includes(q)
        || (u.levelLabel || '').toLowerCase().includes(q)
        || (u.sources || []).some((s) => (s.label || '').toLowerCase().includes(q))
      );
    });
  }, [data?.catalog?.users, data?.effectiveUsers, searchQuery, stagedAdds]);

  const roleAccessList = useMemo(() => {
    const base = data?.roleAccess || [];
    const byId = new Map(base.map((r) => [String(r.roleId), r]));
    const catalogRoleById = new Map((data?.catalog?.roles || []).map((r) => [String(r.id), r]));
    for (const add of stagedAdds) {
      if (add.principalType === 'role' && !byId.has(String(add.principalId))) {
        const r = catalogRoleById.get(String(add.principalId));
        byId.set(String(add.principalId), {
          roleId: String(add.principalId),
          name: r?.name || 'Role',
          systemKey: r?.systemKey || null,
          isSystem: Boolean(r?.isSystem),
          isAdminRole: false,
          memberCount: r?.memberCount || 0,
          canAddGrants: true,
          grants: [],
        });
      }
    }
    const q = searchQuery.trim().toLowerCase();
    return Array.from(byId.values()).filter((r) => !q || (r.name || '').toLowerCase().includes(q));
  }, [data?.catalog?.roles, data?.roleAccess, searchQuery, stagedAdds]);

  const directUserList = useMemo(() => {
    const base = data?.directUserAccess || [];
    const byId = new Map(base.map((u) => [String(u.userId), u]));
    const catalogUserById = new Map((data?.catalog?.users || []).map((u) => [String(u.id), u]));
    for (const add of stagedAdds) {
      if (add.principalType === 'user' && !byId.has(String(add.principalId))) {
        const u = catalogUserById.get(String(add.principalId));
        byId.set(String(add.principalId), {
          userId: String(add.principalId),
          username: u?.username || 'user',
          displayName: u?.displayName || u?.username || 'User',
          grants: [],
        });
      }
    }
    const q = searchQuery.trim().toLowerCase();
    return Array.from(byId.values()).filter((u) => (
      !q
      || (u.displayName || '').toLowerCase().includes(q)
      || (u.username || '').toLowerCase().includes(q)
    ));
  }, [data?.catalog?.users, data?.directUserAccess, searchQuery, stagedAdds]);

  if (!isOpen) return null;

  const eyebrow = resourceType === 'show'
    ? 'SHOW ACCESS'
    : `PROJECT ACCESS${data?.resource?.musicalNumber ? ` · ${data.resource.musicalNumber}` : ''}`;
  const heading = data?.resource?.name || resourceTitle || (resourceType === 'show' ? 'Show' : 'Project');

  return (
    <div
      className="player-theme daw-theme fixed inset-0 z-[90] flex items-start justify-center bg-[var(--player-bg-scrim)] backdrop-blur-sm px-4 pt-4 sm:pt-[min(7vh,56px)] pb-4"
      data-player-theme="dark-gold"
      onClick={() => { if (!saving) onClose?.(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Manage access for ${heading}`}
        onClick={(event) => event.stopPropagation()}
        className="flex flex-col w-full max-w-4xl h-[min(680px,calc(100dvh-2rem))] sm:h-[min(680px,calc(100dvh-min(14vh,112px)))] overflow-hidden rounded-2xl border border-[var(--player-border-strong)] bg-[var(--player-bg-surface)] text-[var(--player-text-primary)] shadow-[var(--player-shadow-popover)]"
      >
        {/* Pinned Header */}
        <div className="shrink-0 flex items-start justify-between gap-4 border-b border-[var(--player-border-subtle)] px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--player-accent-text)]">
                {eyebrow}
              </span>
              <AccessTypeInfoButton />
            </div>
            <h2 className="mt-0.5 truncate text-lg font-bold tracking-tight text-[var(--player-text-primary)]">
              {heading}
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {resourceType === 'project' && data?.actor?.canManageShow && data?.resource?.showId && onSwitchToShowAccess ? (
              <button
                type="button"
                onClick={() => onSwitchToShowAccess({ id: data.resource.showId, name: data.resource.showName })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--player-text-secondary)] hover:bg-[var(--player-hover)] hover:text-[var(--player-text-primary)] transition-colors"
              >
                <span>Show access</span>
                <ArrowRight size={13} />
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => { if (!saving) onClose?.(); }}
              aria-label="Close access dialog"
              className="rounded-lg p-1.5 text-[var(--player-text-muted)] hover:bg-[var(--player-hover)] hover:text-[var(--player-text-primary)] transition-colors"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Pinned Tabs + Search */}
        <div className="shrink-0 space-y-3 border-b border-[var(--player-border-subtle)] px-5 py-3.5">
          {data?.resource?.published ? (
            <div className="flex items-center gap-2 rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-3 py-2 text-xs text-[var(--player-text-secondary)]">
              <Globe size={14} className="shrink-0 text-[var(--player-accent-text)]" />
              <span>Published — all signed-in users can listen to the Tutti mix in Player.</span>
            </div>
          ) : null}

          {data?.catalog ? (
            <QuickAddAccessBar
              catalog={data.catalog}
              actor={data.actor}
              lockedScope={lockedScope}
              disabled={saving || loading}
              onStageAdd={handleStageAdd}
            />
          ) : null}

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface-subtle)] p-1">
              {[
                { id: 'users', label: `All Users (${effectiveUsersList.length})` },
                { id: 'roles', label: `Roles (${roleAccessList.length})` },
                { id: 'direct', label: `Direct Users (${directUserList.length})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    activeTab === tab.id
                      ? 'bg-[var(--player-bg-active-segment)] text-[var(--player-text-primary)] font-semibold'
                      : 'text-[var(--player-text-secondary)] hover:bg-[var(--player-hover)] hover:text-[var(--player-text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative sm:w-64">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--player-text-muted)]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Filter users or roles…"
                className="h-9 w-full rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-canvas)] pl-8 pr-3 text-xs text-[var(--player-text-primary)] placeholder:text-[var(--player-text-muted)] focus:border-[var(--player-accent-border)] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 [scrollbar-gutter:stable]">
          {error ? (
            <div className="mb-3 flex items-start gap-2 rounded-xl border border-[var(--player-danger-border)] bg-[var(--player-danger-soft)] px-3.5 py-2.5 text-xs text-[var(--player-danger-text)]">
              <AlertCircle size={15} className="mt-0.5 shrink-0 text-[var(--player-danger)]" />
              <span>{error}</span>
            </div>
          ) : null}

          {loading && !data ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-[var(--player-text-muted)]">
              <Loader2 size={16} className="animate-spin" />
              <span>Loading access rules…</span>
            </div>
          ) : activeTab === 'users' ? (
            effectiveUsersList.length ? (
              <div className="space-y-2">
                {effectiveUsersList.map((user) => {
                  const rowKey = `user:${user.userId}`;
                  const expanded = expandedIds.has(rowKey);
                  const mergedGrants = mergePrincipalGrants('user', user.userId, user.allGrants || []);
                  return (
                    <div
                      key={user.userId}
                      className="overflow-hidden rounded-xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface-subtle)]"
                    >
                      <button
                        type="button"
                        onClick={() => toggleExpanded(rowKey)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--player-hover)] transition-colors"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] text-xs font-bold text-[var(--player-text-secondary)]">
                            {userInitials(user.displayName, user.username)}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-sm font-semibold text-[var(--player-text-primary)]">
                                {user.displayName}
                              </span>
                              <span className="truncate text-xs text-[var(--player-text-muted)]">
                                @{user.username}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              {(user.sources || []).map((src, idx) => (
                                <span
                                  key={`${src.kind}-${src.roleId || src.label}-${idx}`}
                                  className="inline-flex items-center gap-1 rounded-full border border-[var(--player-border-subtle)] bg-[var(--player-bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--player-text-secondary)]"
                                >
                                  {src.kind === 'role' ? <Shield size={10} className="text-[var(--player-accent-text)]" /> : null}
                                  <span>{src.kind === 'role' ? `Role · ${src.label}` : src.label}</span>
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2.5">
                          <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${levelBadgeClass(user.levelKey)}`}>
                            {user.levelLabel}
                          </span>
                          {expanded
                            ? <ChevronDown size={15} className="text-[var(--player-text-muted)]" />
                            : <ChevronRight size={15} className="text-[var(--player-text-muted)]" />}
                        </div>
                      </button>

                      {expanded ? (
                        <div className="border-t border-[var(--player-border-subtle)] bg-[var(--player-bg-surface)]">
                          <GrantRulesTable
                            grants={mergedGrants}
                            catalog={data?.catalog}
                            canEdit={!user.isAdmin}
                            disabled={saving}
                            lockedScope={lockedScope}
                            onAdd={() => handleStageAddDefaultForPrincipal('user', user.userId, false)}
                            onChange={handleStageChange}
                            onRemove={handleStageRemove}
                          />
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-[var(--player-border-default)] px-6 py-12 text-center text-sm text-[var(--player-text-muted)]">
                No matching users with explicit access.
              </div>
            )
          ) : activeTab === 'roles' ? (
            roleAccessList.length ? (
              <div className="space-y-3">
                {roleAccessList.map((role) => {
                  const mergedGrants = mergePrincipalGrants('role', role.roleId, role.grants || []);
                  const isDefaultUserRole = role.systemKey === 'default_user';
                  return (
                    <div
                      key={role.roleId}
                      className="overflow-hidden rounded-xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface-subtle)]"
                    >
                      <div className="flex items-center justify-between gap-3 border-b border-[var(--player-border-subtle)] px-4 py-2.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <Shield size={14} className="shrink-0 text-[var(--player-accent-text)]" />
                          <span className="truncate text-sm font-semibold text-[var(--player-text-primary)]">{role.name}</span>
                          <span className="rounded-full border border-[var(--player-border-subtle)] bg-[var(--player-bg-elevated)] px-2 py-0.5 text-[11px] tabular-nums text-[var(--player-text-secondary)]">
                            {role.memberCount} {role.memberCount === 1 ? 'member' : 'members'}
                          </span>
                        </div>
                        {role.isAdminRole ? (
                          <span className="text-xs text-[var(--player-text-muted)]">Full access (managed in Admin)</span>
                        ) : null}
                      </div>
                      <div className="bg-[var(--player-bg-surface)]">
                        {role.isAdminRole ? (
                          <div className="px-4 py-3 text-xs text-[var(--player-text-muted)]">
                            Admins automatically have full management access across all shows and projects.
                          </div>
                        ) : (
                          <GrantRulesTable
                            grants={mergedGrants}
                            catalog={data?.catalog}
                            canEdit={role.canAddGrants}
                            disabled={saving}
                            lockedScope={lockedScope}
                            excludedPermissions={isDefaultUserRole && !data?.actor?.isAdmin ? NON_READER_PERMISSIONS : []}
                            onAdd={() => handleStageAddDefaultForPrincipal('role', role.roleId, isDefaultUserRole)}
                            onChange={handleStageChange}
                            onRemove={handleStageRemove}
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-[var(--player-border-default)] px-6 py-12 text-center text-sm text-[var(--player-text-muted)]">
                No roles currently have rules on this {resourceType}. Use "Grant access" above to add a role.
              </div>
            )
          ) : directUserList.length ? (
            <div className="space-y-3">
              {directUserList.map((user) => {
                const mergedGrants = mergePrincipalGrants('user', user.userId, user.grants || []);
                return (
                  <div
                    key={user.userId}
                    className="overflow-hidden rounded-xl border border-[var(--player-border-subtle)] bg-[var(--player-bg-surface-subtle)]"
                  >
                    <div className="flex items-center justify-between gap-3 border-b border-[var(--player-border-subtle)] px-4 py-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] text-[11px] font-bold text-[var(--player-text-secondary)]">
                          {userInitials(user.displayName, user.username)}
                        </span>
                        <span className="truncate text-sm font-semibold text-[var(--player-text-primary)]">{user.displayName}</span>
                        <span className="truncate text-xs text-[var(--player-text-muted)]">@{user.username}</span>
                      </div>
                    </div>
                    <div className="bg-[var(--player-bg-surface)]">
                      <GrantRulesTable
                        grants={mergedGrants}
                        catalog={data?.catalog}
                        canEdit={true}
                        disabled={saving}
                        lockedScope={lockedScope}
                        onAdd={() => handleStageAddDefaultForPrincipal('user', user.userId, false)}
                        onChange={handleStageChange}
                        onRemove={handleStageRemove}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--player-border-default)] px-6 py-12 text-center text-sm text-[var(--player-text-muted)]">
              No users have direct rules on this {resourceType}. Use "Grant access" above to add a user.
            </div>
          )}
        </div>

        {/* Pinned Footer with Unsaved Save/Discard Bar */}
        <div className="shrink-0 flex items-center justify-between gap-3 border-t border-[var(--player-border-subtle)] bg-[var(--player-bg-surface-subtle)] px-5 py-3">
          {pendingChangeCount > 0 ? (
            <>
              <div className="text-xs font-medium text-[var(--player-accent-text)] tabular-nums">
                {pendingChangeCount} unsaved {pendingChangeCount === 1 ? 'change' : 'changes'}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    resetStaged();
                    setError('');
                  }}
                  className="rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-3.5 py-1.5 text-xs font-medium text-[var(--player-text-secondary)] hover:bg-[var(--player-hover)] hover:text-[var(--player-text-primary)] transition-colors disabled:opacity-45"
                >
                  Discard
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSave}
                  className="player-play-cta inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold disabled:opacity-45"
                >
                  {saving ? <Loader2 size={13} className="animate-spin" /> : null}
                  <span>{saving ? 'Saving…' : 'Save changes'}</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="inline-flex items-center gap-1.5 text-xs text-[var(--player-text-muted)]">
                <Users size={13} />
                <span>Showing roles and direct users with access to this {resourceType}.</span>
              </div>
              <button
                type="button"
                onClick={() => onClose?.()}
                className="rounded-lg border border-[var(--player-border-default)] bg-[var(--player-bg-elevated)] px-4 py-1.5 text-xs font-semibold text-[var(--player-text-primary)] hover:bg-[var(--player-hover)] transition-colors"
              >
                Close
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
