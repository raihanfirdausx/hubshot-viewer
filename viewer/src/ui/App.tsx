import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownUp, ArrowLeftRight, ChevronDown, CircleHelp, Clock3, Database, KeyRound, Download, Eye, EyeOff, FileKey2, LoaderCircle, LockKeyhole, LogOut, Search, ShieldCheck, Table2, X } from 'lucide-react';
import { flexRender, getCoreRowModel, getFilteredRowModel, getSortedRowModel, useReactTable, type ColumnDef, type SortingState, type VisibilityState } from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { stringify } from 'yaml';
import { downloadAsset, downloadJson, loadManifest, loadRepoConfig, saveRepoConfig, triggerManualSnapshot, type Manifest } from '../lib/github';
import { reconstruct, type DataRow } from '../lib/database';

const OBJECT_LABELS: Record<string, string> = { contacts: 'Contacts', companies: 'Companies', deals: 'Deals' };
const PROPERTY_OBJECTS = ['contacts', 'companies', 'deals'] as const;
const CORE_PROPERTIES: Record<string, string[]> = { contacts: ['firstname', 'lastname'], companies: ['name'], deals: ['dealname'] };
const TECHNICAL_PROPERTIES = ['id', 'record_name', 'snapshot_date', 'is_deleted', 'hs_lastmodifieddate'];
type HubShotConfig = { format_version: number; history_months?: number; portal_id?: string; schedule?: { time?: string; timezone?: string }; objects: Record<string, { enabled?: boolean; properties?: string[]; [key: string]: unknown }> };
type PropertyOption = { name: string; label?: string; type?: string; field_type?: string; options?: { value: string; label: string }[] };
type PropertyCatalog = Record<string, PropertyOption[]>;
type LookupCatalogFile = { properties?: PropertyCatalog };

async function latestPropertyCatalog(repository: string, readToken: string, data: Manifest): Promise<PropertyCatalog> {
  const latest = [...data.lookups].sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!latest) return {};
  const lookups = await downloadJson<LookupCatalogFile>(repository, readToken, latest.release_tag, latest.asset);
  return lookups.properties ?? {};
}

export default function App() {
  const [repo, setRepo] = useState('');
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [repoConfig, setRepoConfig] = useState<HubShotConfig | null>(null);
  const [propertyCatalog, setPropertyCatalog] = useState<PropertyCatalog>({});
  const [propertySettingsOpen, setPropertySettingsOpen] = useState(false);
  const [activePropertyObject, setActivePropertyObject] = useState<string>('deals');
  const [propertySearch, setPropertySearch] = useState('');
  const [draftProperties, setDraftProperties] = useState<Record<string, string[]>>({});
  const [draftEnabled, setDraftEnabled] = useState<Record<string, boolean>>({});
  const [writeToken, setWriteToken] = useState('');
  const [scheduleTime, setScheduleTime] = useState('02:00');
  const [scheduleTimezone, setScheduleTimezone] = useState('GMT+7');
  const propertyTriggerRef = useRef<HTMLButtonElement>(null);
  const propertyDialogRef = useRef<HTMLElement>(null);
  const [objectType, setObjectType] = useState('deals');
  const [selectedDate, setSelectedDate] = useState('');
  const [compareDate, setCompareDate] = useState('');
  const [rows, setRows] = useState<DataRow[]>([]);
  const [previousRows, setPreviousRows] = useState<DataRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [query, setQuery] = useState('');
  const [valueLabels, setValueLabels] = useState<Record<string, Record<string, string>>>({});
  const [sorting, setSorting] = useState<SortingState>([]);
  const [visibility, setVisibility] = useState<VisibilityState>({});

  const objectManifest = manifest?.objects[objectType];
  const successfulDates = useMemo(() => [...new Set((manifest?.runs ?? []).filter(run => run.status === 'success').map(run => run.date))].sort().reverse(), [manifest]);
  const latestRun = [...(manifest?.runs ?? [])].sort((a, b) => (b.started_at ?? b.date).localeCompare(a.started_at ?? a.date))[0];
  const missedDates = useMemo(() => {
    const sorted = [...successfulDates].sort();
    return sorted.slice(1).reduce((total, day, index) => total + Math.max(0, Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${sorted[index]}T00:00:00Z`)) / 86400000) - 1), 0);
  }, [successfulDates]);
  const unavailableProperties = (objectManifest?.properties ?? []).filter(property => {
    const since = objectManifest?.property_history?.[property]?.tracked_since;
    return !!since && !!selectedDate && selectedDate < since;
  });

  async function connect() {
    setBusy(true); setMessage('Connecting to your private repository…');
    try {
      const result = await loadManifest(repo, token);
      const [config, catalog] = await Promise.all([loadRepoConfig<HubShotConfig>(repo, token), latestPropertyCatalog(repo, token, result)]);
      setManifest(result); setRepoConfig(config); setPropertyCatalog(catalog); setSelectedDate((result.runs.filter(run => run.status === 'success').map(run => run.date).sort().reverse()[0]) ?? '');
      setMessage('Connected. Your token stays in this browser tab.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not connect.'); }
    finally { setBusy(false); }
  }

  async function takeSnapshotNow() {
    const dispatchToken = window.prompt('Enter a fine-grained GitHub token for the HubShot engine repository with Actions: read and Actions: write. It is used only for this request.');
    if (!dispatchToken) return;
    setBusy(true); setMessage('Checking collector status and requesting a manual snapshot…');
    try { await triggerManualSnapshot(repo, dispatchToken); setMessage('Manual snapshot queued. The collector will replace today’s snapshot when the run completes.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not start manual snapshot.'); }
    finally { setBusy(false); }
  }

  function disconnect() {
    setManifest(null); setRepoConfig(null); setPropertyCatalog({}); setToken(''); setWriteToken(''); setRows([]); setPreviousRows([]); setMessage('Disconnected. GitHub tokens have been cleared from this tab.');
  }

  function openPropertySettings() {
    if (!repoConfig) { setMessage('Could not load hubshot.config.yml. Check that your repository contains the HubShot configuration file.'); return; }
    setDraftProperties(Object.fromEntries(PROPERTY_OBJECTS.map(name => [name, [...(repoConfig.objects[name]?.properties ?? [])]])));
    setDraftEnabled(Object.fromEntries(PROPERTY_OBJECTS.map(name => [name, repoConfig.objects[name]?.enabled ?? false])));
    setScheduleTime(repoConfig.schedule?.time ?? '02:00');
    setScheduleTimezone(repoConfig.schedule?.timezone ?? 'GMT+7');
    setActivePropertyObject(objectType);
    setPropertySearch('');
    setPropertySettingsOpen(true);
  }

  function closePropertySettings() { setPropertySettingsOpen(false); setWriteToken(''); propertyTriggerRef.current?.focus(); }

  function toggleProperty(property: string) {
    setDraftProperties(current => {
      const selected = current[activePropertyObject] ?? [];
      if (selected.includes(property)) return { ...current, [activePropertyObject]: selected.filter(name => name !== property) };
      if (selected.length >= 20) return current;
      return { ...current, [activePropertyObject]: [...selected, property] };
    });
  }

  function buildUpdatedConfig(): HubShotConfig {
    if (!repoConfig) throw new Error('The repository configuration is unavailable.');
    const objects = { ...repoConfig.objects };
    for (const name of PROPERTY_OBJECTS) {
      const properties = [...new Set(draftProperties[name] ?? [])];
      if (properties.length > 20) throw new Error(`${OBJECT_LABELS[name]} has more than 20 selected properties.`);
      objects[name] = { ...objects[name], enabled: !!draftEnabled[name], properties };
    }
    return { ...repoConfig, format_version: 1, history_months: 13, schedule: { time: scheduleTime, timezone: scheduleTimezone }, objects };
  }

  async function persistPropertySettings() {
    if (!writeToken) { setMessage('Add a separate GitHub token with Contents: write to save settings from this screen.'); return; }
    setBusy(true); setMessage('Saving property selections to your repository…');
    try {
      const updated = buildUpdatedConfig();
      await saveRepoConfig(repo, writeToken, stringify(updated));
      setRepoConfig(updated); setWriteToken(''); setPropertySettingsOpen(false);
      propertyTriggerRef.current?.focus();
      setMessage('Settings saved. Daily schedule updated; GitHub Actions checks the selected time every 5 minutes. New properties get a fresh checkpoint.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save settings.'); }
    finally { setBusy(false); }
  }

  function downloadPropertyConfig() {
    try {
      const yaml = stringify(buildUpdatedConfig());
      const url = URL.createObjectURL(new Blob([yaml], { type: 'text/yaml;charset=utf-8' }));
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'hubshot.config.yml'; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage('Configuration downloaded. Replace hubshot.config.yml in your repository to apply these settings.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not build the configuration file.'); }
  }

  async function fetchRows(date: string, spec = objectManifest): Promise<DataRow[]> {
    if (!manifest || !spec) return [];
    const checkpoints = spec.checkpoints.filter(item => item.date <= date).sort((a, b) => b.date.localeCompare(a.date));
    const checkpoint = checkpoints[0];
    if (!checkpoint) throw new Error(`No checkpoint exists for ${OBJECT_LABELS[objectType]} on or before ${date}.`);
    const refs = [checkpoint, ...spec.deltas.filter(item => item.date > checkpoint.date && item.date <= date).sort((a, b) => a.date.localeCompare(b.date))];
    const fileData: { name: string; buffer: ArrayBuffer }[] = [];
    for (const ref of refs) for (const asset of ref.assets) fileData.push({ name: asset, buffer: await downloadAsset(repo, token, ref.release_tag, asset) });
    return reconstruct(fileData);
  }

  async function loadValueLabels(date: string) {
    if (!manifest) return;
    const ref = [...manifest.lookups].filter(item => item.date <= date).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!ref) { setValueLabels({}); return; }
    const data = await downloadJson<{ owners?: any[]; properties?: Record<string, any[]>; pipelines?: Record<string, any[]> }>(repo, token, ref.release_tag, ref.asset);
    const map: Record<string, Record<string, string>> = {};
    for (const owner of data.owners ?? []) map.hubspot_owner_id = { ...(map.hubspot_owner_id ?? {}), [String(owner.id)]: [owner.firstName, owner.lastName].filter(Boolean).join(' ') || owner.email || String(owner.id) };
    for (const [kind, properties] of Object.entries(data.properties ?? {})) {
      for (const property of properties) {
        const labels = Object.fromEntries((property.options ?? []).map((option: any) => [String(option.value), String(option.label)]));
        map[property.name] = { ...(map[property.name] ?? {}), ...labels };
      }
      if (kind === 'deals') for (const pipeline of data.pipelines?.deals ?? []) {
        for (const stage of pipeline.stages ?? []) map.dealstage = { ...(map.dealstage ?? {}), [String(stage.id)]: String(stage.label) };
        map.pipeline = { ...(map.pipeline ?? {}), [String(pipeline.id)]: String(pipeline.label) };
      }
    }
    setValueLabels(map);
  }

  async function openSnapshot(date = selectedDate) {
    if (!date || !manifest || !objectManifest) return;
    setBusy(true); setMessage('Loading the nearest checkpoint and daily changes…');
    try {
      const data = await fetchRows(date);
      await loadValueLabels(date);
      setRows(data); setPreviousRows([]); setMessage(`${data.length.toLocaleString()} records loaded for ${date}.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not load snapshot.'); }
    finally { setBusy(false); }
  }

  async function compare() {
    if (!selectedDate || !compareDate) return;
    setBusy(true); setMessage('Loading both dates for comparison…');
    try {
      const before = await fetchRows(compareDate); const after = await fetchRows(selectedDate);
      await loadValueLabels(selectedDate);
      setPreviousRows(before); setRows(after); setMessage(`Comparing ${compareDate} with ${selectedDate}.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not compare dates.'); }
    finally { setBusy(false); }
  }

  const displayRows = useMemo(() => {
    if (!previousRows.length) return rows;
    const before = new Map(previousRows.map(row => [row.id, row]));
    const after = new Map(rows.map(row => [row.id, row]));
    const all = new Set([...before.keys(), ...after.keys()]);
    return [...all].map(id => {
      const oldRow = before.get(id), newRow = after.get(id);
      const status = !oldRow ? 'Added' : !newRow ? 'Removed' : Object.keys(newRow).some(key => newRow[key] !== oldRow[key]) ? 'Changed' : 'Unchanged';
      return { ...(newRow ?? oldRow!), _change: status, ...Object.fromEntries((objectManifest?.properties ?? []).map(key => [`before_${key}`, oldRow?.[key] ?? null])) };
    }).filter(row => row._change !== 'Unchanged');
  }, [rows, previousRows, objectManifest]);

  const columns = useMemo<ColumnDef<DataRow>[]>(() => {
    const keys = Object.keys(displayRows[0] ?? { id: '', record_name: '', ...(objectManifest?.properties.reduce((obj, key) => ({ ...obj, [key]: '' }), {}) ?? {}) }).filter(key => key !== 'snapshot_date' && key !== 'is_deleted' && key !== 'hs_lastmodifieddate');
    return keys.map(key => ({ accessorKey: key, header: key === 'record_name' ? 'Record name' : key === '_change' ? 'Change' : key.replace(/^before_/, 'Before · ').replaceAll('_', ' '), cell: info => {
      const raw = info.getValue();
      if (raw == null) return '—';
      const value = String(raw);
      if (key.startsWith('before_')) return value;
      return valueLabels[key]?.[value] ?? value;
    }}));
  }, [displayRows, objectManifest, valueLabels]);

  const table = useReactTable({ data: displayRows, columns, state: { sorting, globalFilter: query, columnVisibility: visibility }, onSortingChange: setSorting, onColumnVisibilityChange: setVisibility, getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(), getFilteredRowModel: getFilteredRowModel(), globalFilterFn: 'includesString' });
  const virtualizer = useVirtualizer({ count: table.getRowModel().rows.length, getScrollElement: () => document.getElementById('table-scroll'), estimateSize: () => 42, overscan: 10 });
  const activePropertyList = propertyCatalog[activePropertyObject] ?? [];
  const filteredPropertyList = activePropertyList.filter(property => `${property.label ?? ''} ${property.name}`.toLowerCase().includes(propertySearch.toLowerCase()) && !TECHNICAL_PROPERTIES.includes(property.name) && !CORE_PROPERTIES[activePropertyObject]?.includes(property.name));
  const selectedPropertyCount = draftProperties[activePropertyObject]?.length ?? repoConfig?.objects[activePropertyObject]?.properties?.length ?? 0;
  const enabledObjectCount = PROPERTY_OBJECTS.filter(name => draftEnabled[name] ?? repoConfig?.objects[name]?.enabled).length;

  useEffect(() => {
    if (!propertySettingsOpen) return;
    const dialog = propertyDialogRef.current;
    const focusable = () => [...(dialog?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), [tabindex="0"]') ?? [])];
    focusable()[0]?.focus();
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') { event.preventDefault(); setPropertySettingsOpen(false); setWriteToken(''); propertyTriggerRef.current?.focus(); }
      if (event.key === 'Tab') {
        const items = focusable();
        if (!items.length) return;
        const first = items[0], last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [propertySettingsOpen]);

  async function exportCsv() {
    if (!rows.length) return;
    const values = displayRows; const headers = [...new Set(values.flatMap(row => Object.keys(row)))];
    const csv = [headers, ...values.map(row => { const record = row as unknown as Record<string, unknown>; return headers.map(key => record[key] ?? ''); })].map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = `hubshot-${objectType}-${selectedDate}${previousRows.length ? '-compare' : ''}.csv`; anchor.click(); URL.revokeObjectURL(url);
  }

  return <div className="shell">
    <header className="topbar"><a className="brand" href="#"><span className="brand-mark"><Database size={18}/></span><span>HubShot</span><span className="brand-tag">HISTORY</span></a><div className="header-right"><span className="privacy"><LockKeyhole size={14}/> Private by design</span>{manifest ? <button className="button ghost" onClick={disconnect}><LogOut size={15}/> Disconnect</button> : <span className="help"><CircleHelp size={17}/></span>}</div></header>
    <main>
      {!manifest ? <section className="connect-layout"><div className="intro"><span className="eyebrow"><span className="live-dot"/> YOUR CRM, OVER TIME</span><h1>Know what changed.<br/><span>See what it looked like.</span></h1><p>Explore your HubSpot history by date. Your records stay in your private GitHub repository and are opened directly in this browser.</p><div className="security-points"><span><ShieldCheck size={17}/> Read-only access</span><span><EyeOff size={17}/> No HubShot data storage</span><span><Clock3 size={17}/> 13 months of history</span></div></div><section className="connect-card"><div className="card-icon"><KeyRound size={20}/></div><h2>Connect your repository</h2><p>Use a fine-grained token limited to this repository with <b>Contents: read-only</b>.</p><label>GitHub repository</label><div className="input-wrap"><Database size={16}/><input value={repo} onChange={event => setRepo(event.target.value)} placeholder="owner/private-repo" autoComplete="off" /></div><label>Fine-grained access token</label><div className="input-wrap"><FileKey2 size={16}/><input type={showToken ? 'text' : 'password'} value={token} onChange={event => setToken(event.target.value)} placeholder="github_pat_…" autoComplete="off"/><button className="icon-button" type="button" aria-label="Toggle token visibility" onClick={() => setShowToken(!showToken)}>{showToken ? <EyeOff size={16}/> : <Eye size={16}/>}</button></div><button className="button primary full" onClick={connect} disabled={busy || !repo || !token}>{busy ? <LoaderCircle className="spin" size={16}/> : <LockKeyhole size={16}/>} Connect securely</button><div className="card-foot"><LockKeyhole size={13}/> Token remains in this tab’s memory</div><div className="card-foot"><a href="/setup.html" target="_blank" rel="noreferrer">First-time setup guide ↗</a></div>{message && <div className="message" role="status">{message}</div>}</section><div className="connect-note"><span className="note-icon"><ShieldCheck size={18}/></span><span><b>Your data stays yours.</b> HubShot has no server that receives CRM data. The viewer reads from GitHub directly, and your token is cleared when you disconnect or close this tab.</span></div></section> : <>
        <div className="workspace-head"><div><div className="eyebrow"><span className="live-dot"/> PRIVATE REPOSITORY</div><h1>Snapshot explorer</h1><p className="repo-line"><LockKeyhole size={14}/>{repo}<span className="divider-dot"/>Portal {manifest.portal_id}</p></div><button className="button primary" disabled={busy} onClick={takeSnapshotNow}>{busy ? <LoaderCircle className="spin" size={15}/> : <Database size={15}/>} Take snapshot now</button></div>
        <div className="stats-row"><div className="stat-card"><span>HISTORY WINDOW</span><strong>13 months</strong><small>Automatic retention</small></div><div className="stat-card"><span>LAST SNAPSHOT</span><strong>{successfulDates[0] ?? '—'}</strong><small>Latest successful run</small></div><div className="stat-card"><span>AVAILABLE DATES</span><strong>{successfulDates.length}</strong><small>{missedDates ? `${missedDates} missing daily snapshots` : 'Successful snapshots'}</small></div><div className="stat-card status"><span>COLLECTOR STATUS</span><strong><i className="status-dot" style={{ background: latestRun?.status === 'success' ? '#28b394' : '#e5a33b' }}/>{latestRun?.status ?? 'Unknown'}</strong><small>Last attempt {latestRun?.date ?? '—'}</small></div></div>
        <section className="data-card">
          <div className="property-config-bar">
            <span>Adjust tracked fields whenever your needs change. New properties start collecting from a new checkpoint.</span>
            <button ref={propertyTriggerRef} className="button outline" onClick={openPropertySettings}>Manage properties</button>
          </div>
          <div className="toolbar">
            <div className="selectors">
              <label className="select-field">
                <span>OBJECT</span>
                <div className="select-wrap">
                  <Table2 size={15} />
                  <select value={objectType} onChange={event => { setObjectType(event.target.value); setRows([]); setPreviousRows([]); }}>
                    <option value="deals">Deals</option>
                    <option value="contacts">Contacts</option>
                    <option value="companies">Companies</option>
                  </select>
                  <ChevronDown size={14} />
                </div>
              </label>
              <label className="select-field">
                <span>AS OF DATE</span>
                <div className="select-wrap">
                  <Clock3 size={15} />
                  <select value={selectedDate} onChange={event => setSelectedDate(event.target.value)}>
                    <option value="">Choose a snapshot</option>
                    {successfulDates.map(day => <option key={day} value={day}>{day}</option>)}
                  </select>
                  <ChevronDown size={14} />
                </div>
              </label>
              <button className="button primary load-button" disabled={busy || !selectedDate || !manifest.objects[objectType]} onClick={() => openSnapshot()}>
                {busy ? <LoaderCircle className="spin" size={15} /> : <ArrowDownUp size={15} />} Load snapshot
              </button>
            </div>
            <div className="compare-bar">
              <span className="compare-title"><ArrowLeftRight size={15} /> Compare</span>
              <select value={compareDate} onChange={event => setCompareDate(event.target.value)}>
                <option value="">Choose another date</option>
                {successfulDates.filter(day => day !== selectedDate).map(day => <option key={day} value={day}>{day}</option>)}
              </select>
              <button className="button outline" onClick={compare} disabled={busy || !selectedDate || !compareDate}>Compare dates</button>
            </div>
          </div>
        <div className="table-tools"><div className="table-count"><b>{table.getFilteredRowModel().rows.length.toLocaleString()}</b> records{previousRows.length > 0 && <span className="change-count"> · {displayRows.length} changes</span>}</div><div className="tool-actions"><div className="search-box"><Search size={15}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search records…"/></div><details className="column-picker"><summary><ChevronDown size={14}/> Columns</summary><div className="column-menu">{table.getAllLeafColumns().map(column => <label key={column.id}><input type="checkbox" checked={column.getIsVisible()} onChange={column.getToggleVisibilityHandler()}/>{column.id.replaceAll('_', ' ')}</label>)}</div></details><button className="button export" onClick={exportCsv} disabled={!rows.length} title="Export CSV"><Download size={15}/> Export CSV</button></div></div>
        <div id="table-scroll" className="table-scroll"><table className="data-table"><thead><tr>{table.getHeaderGroups().map(group => group.headers.map(header => <th key={header.id} onClick={header.column.getToggleSortingHandler()}>{flexRender(header.column.columnDef.header, header.getContext())}<span className="sort-mark">{header.column.getIsSorted() === 'asc' ? '↑' : header.column.getIsSorted() === 'desc' ? '↓' : ''}</span></th>))}</tr></thead><tbody style={{ height: `${virtualizer.getTotalSize()}px`, position: 'relative' }}>{virtualizer.getVirtualItems().map(virtualRow => { const row = table.getRowModel().rows[virtualRow.index]; return <tr key={row.id} data-index={virtualRow.index} ref={virtualizer.measureElement} style={{ position: 'absolute', transform: `translateY(${virtualRow.start}px)`, display: 'flex', width: '100%' }} className={row.original._change === 'Added' ? 'row-added' : row.original._change === 'Removed' ? 'row-removed' : ''}>{row.getVisibleCells().map(cell => <td key={cell.id} style={{ width: `${100 / row.getVisibleCells().length}%` }}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>; })}</tbody></table>{!rows.length && <div className="empty-state"><div className="empty-icon"><Table2 size={23}/></div><b>Choose a date to explore</b><span>Pick an object and a snapshot date to load your data.</span></div>}</div><div className="table-footer"><span><i className="mini-shield"/> Data loaded directly from your private GitHub repository</span><span>Format v{manifest.format_version} <span className="divider-dot"/> Updated {new Date(manifest.generated_at).toLocaleString()}</span></div></section>
        {unavailableProperties.length > 0 && <div className="toast" role="status">These properties were added later and are unavailable for {selectedDate}: {unavailableProperties.join(', ')}.</div>}
        {message && <div className="toast" role="status">{message}<button onClick={() => setMessage('')} aria-label="Dismiss"><X size={15}/></button></div>}
      </>}
    </main>
    {propertySettingsOpen && <div className="modal-backdrop" onClick={closePropertySettings}><section ref={propertyDialogRef} className="property-modal" role="dialog" aria-modal="true" aria-labelledby="properties-title" onClick={event => event.stopPropagation()}>
      <header className="property-modal-head"><div><span className="eyebrow">REPOSITORY SETTINGS</span><h2 id="properties-title">Tracked properties</h2><p>Select the HubSpot fields this repo will collect going forward.</p></div><button className="icon-button" onClick={closePropertySettings} aria-label="Close property settings"><X size={19}/></button></header>
      <div className="property-modal-body"><nav className="property-object-tabs" aria-label="CRM object type">{PROPERTY_OBJECTS.map(name => <button key={name} type="button" aria-pressed={activePropertyObject === name} className={activePropertyObject === name ? 'active' : ''} onClick={() => { setActivePropertyObject(name); setPropertySearch(''); }}>{OBJECT_LABELS[name]}<small>{draftProperties[name]?.length ?? 0}/20</small></button>)}</nav>
        <section className="property-chooser"><div className="object-enable"><label><input type="checkbox" checked={!!draftEnabled[activePropertyObject]} disabled={!!draftEnabled[activePropertyObject] && enabledObjectCount <= 1} onChange={event => setDraftEnabled(current => ({ ...current, [activePropertyObject]: event.target.checked }))}/> Collect {OBJECT_LABELS[activePropertyObject].toLowerCase()}</label><span>{selectedPropertyCount} of 20 properties</span></div>
          <div className="property-search"><Search size={15}/><input aria-label="Search HubSpot properties" value={propertySearch} onChange={event => setPropertySearch(event.target.value)} placeholder="Search by label or internal name"/></div>
          <div className="property-list" role="group" aria-label={`${OBJECT_LABELS[activePropertyObject]} properties`}>
            {filteredPropertyList.map(property => {
              const selected = (draftProperties[activePropertyObject] ?? []).includes(property.name);
              const disabled = !selected && (draftProperties[activePropertyObject]?.length ?? 0) >= 20;
              return <label key={property.name} className={`property-option ${disabled ? 'disabled' : ''}`}><input type="checkbox" checked={selected} disabled={disabled} onChange={() => toggleProperty(property.name)}/><span className="property-label">{property.label || property.name}<small>{property.name}</small></span><span className="property-type">{property.type ?? property.field_type ?? 'field'}</span></label>;
            })}
            {filteredPropertyList.length === 0 && <div className="property-empty">{activePropertyList.length === 0 ? 'Property names appear after the collector publishes a schema lookup. Run the latest HubShot workflow, then reconnect.' : 'No properties match this search.'}</div>}
          </div>
        </section>
      </div>
      <div className="property-access"><label>Daily snapshot schedule</label><div style={{display:'flex',gap:10,marginBottom:12}}><label htmlFor="schedule-time" style={{flex:1}}>Capture time (5-minute increments)<input id="schedule-time" type="time" step={300} value={scheduleTime} onChange={event => setScheduleTime(event.target.value)}/></label><label htmlFor="schedule-timezone" style={{flex:1}}>Timezone (fixed GMT offset)<select id="schedule-timezone" value={scheduleTimezone} onChange={event => setScheduleTimezone(event.target.value)}><option>GMT-12</option><option>GMT-11</option><option>GMT-10</option><option>GMT-9</option><option>GMT-8</option><option>GMT-7</option><option>GMT-6</option><option>GMT-5</option><option>GMT-4</option><option>GMT-3:30</option><option>GMT-3</option><option>GMT-2</option><option>GMT-1</option><option>GMT+0</option><option>GMT+1</option><option>GMT+2</option><option>GMT+3</option><option>GMT+3:30</option><option>GMT+4</option><option>GMT+4:30</option><option>GMT+5</option><option>GMT+5:30</option><option>GMT+5:45</option><option>GMT+6</option><option>GMT+6:30</option><option>GMT+7</option><option>GMT+8</option><option>GMT+8:45</option><option>GMT+9</option><option>GMT+9:30</option><option>GMT+10</option><option>GMT+10:30</option><option>GMT+11</option><option>GMT+12</option><option>GMT+12:45</option><option>GMT+13</option><option>GMT+14</option></select></label></div><label htmlFor="settings-write-token">Optional: save directly to GitHub</label><input id="settings-write-token" type="password" value={writeToken} onChange={event => setWriteToken(event.target.value)} placeholder="Fine-grained GitHub token with Contents: write" autoComplete="off"/><p>Use a second token limited to this repository. Contents: write can edit repository files. It is used only to save this config and cleared after a successful save or when you disconnect. Keep the viewer’s read-only token unchanged.</p></div>
      <footer className="property-modal-actions"><button className="button ghost" onClick={downloadPropertyConfig}>Download YAML</button><span className="action-spacer"/><button className="button" onClick={closePropertySettings}>Cancel</button><button className="button primary" onClick={persistPropertySettings} disabled={busy || !writeToken || enabledObjectCount === 0}>{busy ? <LoaderCircle className="spin" size={15}/> : null} Save to repository</button></footer>
    </section></div>}
    <footer className="site-footer"><span>HubShot <span className="divider-dot"/> Private by design</span><a href="https://github.com/raihanfirdausx/hubshot" target="_blank" rel="noreferrer">Documentation <span>↗</span></a></footer>
  </div>;
}

