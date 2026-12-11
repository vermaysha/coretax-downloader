<script lang="ts" module>
  /** This list's share of the tab's Batch: none, this list's (with its count), or another list's. */
  export type ButtonBatch = { state: 'idle' } | { state: 'mine'; label: string } | { state: 'other' };
  /** Spec §10: a plain start, "Lanjutkan Batch sebelumnya (X dari Y)", or only "Mulai baru" with the reason. */
  export type ButtonOffer = { state: 'none' } | { state: 'resumable'; label: string } | { state: 'blocked'; reason: string };
</script>

<script lang="ts">
  // Batch button and popover in a Document List's toolbar (spec §11, variant A).
  import type { Readable } from 'svelte/store';
  import type { BatchScope } from '@/utils/batch';

  interface Props {
    /** One-line naming summary ("asli", "per kolom (…)"), read each time the popover opens. */
    loadNaming: () => Promise<string>;
    /** Current folder state ("belum dipilih", the folder name, …), read each time the popover opens. */
    loadFolder: () => Promise<string>;
    /** Called by "Mulai": starts the Batch. */
    onStart: (scope: BatchScope) => void;
    /** "Lanjutkan Batch sebelumnya": resumes the recorded Batch, in its own scope. */
    onResume: () => void;
    /** "Mulai baru": forgets the recorded Batch and starts one. */
    onStartNew: (scope: BatchScope) => void;
    /** Whether an interrupted Batch can be resumed, read each time the popover opens. */
    loadOffer: () => Promise<ButtonOffer>;
    /** Opens the extension settings. */
    onOpenSettings: () => void;
    /** The Batch in this tab, as it concerns this list. */
    batch: Readable<ButtonBatch>;
  }

  let { loadNaming, loadFolder, onStart, onResume, onStartNew, loadOffer, onOpenSettings, batch }: Props = $props();
  const busy = $derived($batch.state !== 'idle');

  let open = $state(false);
  let folder = $state('…');
  let naming = $state('…');
  let offer = $state<ButtonOffer | null>(null);
  let scope = $state<BatchScope>('all');
  const name = `ctd-scope-${Math.random().toString(36).slice(2)}`;

  $effect(() => {
    if (busy) open = false;
  });

  function toggle() {
    if (busy) return;
    open = !open;
    if (open) {
      offer = null;
      loadOffer().then(
        (o) => (offer = o),
        () => (offer = { state: 'none' }),
      );
      loadNaming().then(
        (n) => (naming = n),
        () => (naming = 'asli'),
      );
      loadFolder().then(
        (f) => (folder = f),
        () => (folder = 'belum dipilih'),
      );
    }
  }

  function start() {
    open = false;
    onStart(scope);
  }

  function resume() {
    open = false;
    onResume();
  }

  function startNew() {
    open = false;
    onStartNew(scope);
  }
</script>

<span class="wrap">
  <button
    type="button"
    class="batch"
    aria-expanded={open}
    aria-busy={$batch.state === 'mine'}
    disabled={$batch.state === 'other'}
    title={$batch.state === 'other' ? 'Batch lain sedang berjalan di tab ini' : undefined}
    onclick={toggle}
  >
    {$batch.state === 'mine' ? $batch.label : '⬇ Unduh semua PDF'}
  </button>
  {#if open}
    <div class="pop" role="dialog" aria-label="Unduh semua PDF">
      <fieldset>
        <legend>Cakupan</legend>
        <label><input type="radio" {name} value="all" bind:group={scope} /> Semua hasil filter</label>
        <label><input type="radio" {name} value="page" bind:group={scope} /> Halaman ini saja</label>
      </fieldset>
      <p class="muted">
        Nama: <b>{naming}</b> · Folder: <b>{folder}</b><br />
        <button type="button" class="link" onclick={onOpenSettings}>Ubah di pengaturan extension</button>
      </p>
      {#if offer?.state === 'blocked'}
        <p class="reason">{offer.reason}</p>
      {/if}
      <div class="actions">
        {#if offer === null}
          <button type="button" class="primary" disabled>Mulai</button>
        {:else if offer.state === 'resumable'}
          <button type="button" class="primary" onclick={resume}>{offer.label}</button>
          <button type="button" class="ghost" onclick={startNew}>Mulai baru</button>
        {:else if offer.state === 'blocked'}
          <button type="button" class="primary" onclick={startNew}>Mulai baru</button>
        {:else}
          <button type="button" class="primary" onclick={start}>Mulai</button>
        {/if}
        <button type="button" class="ghost" onclick={() => (open = false)}>Batal</button>
      </div>
    </div>
  {/if}
</span>

<style>
  .wrap {
    position: relative;
    display: inline-block;
    margin-left: 10px;
    font: 13px/1.4 system-ui, sans-serif;
    color: #1f2a5a;
  }
  .batch {
    background: #fff;
    border: 1.5px solid #c0504d;
    color: #c0504d;
    border-radius: 6px;
    padding: 4px 10px;
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .batch:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .pop {
    position: absolute;
    top: 34px;
    left: 0;
    width: 300px;
    background: #fff;
    border: 1px solid #cfd5e1;
    border-radius: 8px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.15);
    padding: 12px;
    z-index: 1000;
    text-align: left;
  }
  fieldset {
    border: none;
    margin: 0;
    padding: 0;
  }
  legend {
    font-size: 11px;
    font-weight: 600;
    color: #4a5368;
    text-transform: uppercase;
    letter-spacing: 0.3px;
    margin-bottom: 3px;
  }
  label {
    display: block;
    padding: 2px 0;
  }
  .muted {
    color: #6b7487;
    font-size: 12px;
    margin: 8px 0;
  }
  .link {
    border: none;
    background: none;
    padding: 0;
    color: #1f5bd6;
    text-decoration: underline;
    font: inherit;
    cursor: pointer;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .reason {
    color: #8a3b12;
    background: #fff4e5;
    border-radius: 6px;
    padding: 6px 8px;
    font-size: 12px;
    margin: 0 0 8px;
  }
  .primary:disabled {
    opacity: 0.5;
    cursor: wait;
  }
  .primary,
  .ghost {
    border-radius: 6px;
    padding: 5px 12px;
    font: inherit;
    cursor: pointer;
  }
  .primary {
    background: #1f2a5a;
    border: 1px solid #1f2a5a;
    color: #fff;
  }
  .ghost {
    background: #fff;
    border: 1px solid #cfd5e1;
    color: #1f2a5a;
  }
</style>
