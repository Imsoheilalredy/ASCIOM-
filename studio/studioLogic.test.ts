import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultStudioState, ENGINE_CATALOG } from '../engine/defaults';
import {
  ENGINE_FAMILIES,
  getAllFamilyEngineIds,
  getEngineMetaById,
} from './engineFamilies';
import {
  EXPLORE_COLLECTIONS,
  EXPLORE_PRESETS,
  filterExplorePresets,
} from './exploreCatalog';
import {
  buildDuplicateProjectName,
  filterProjects,
  formatRelativeTimestamp,
  parseProjectBackup,
  sanitizeProjectName,
  serializeProjectBackup,
  type SavedProject,
} from './projectLogic';

test('five engine families map cleanly to all 9 real ASCIOM engines without duplicates or omissions', () => {
  assert.equal(ENGINE_FAMILIES.length, 5);
  assert.deepEqual(
    ENGINE_FAMILIES.map((f) => f.label),
    ['Character', 'Color', 'Light', 'Composition', 'Motion']
  );

  const familyIds = getAllFamilyEngineIds();
  const catalogIds = ENGINE_CATALOG.map((e) => e.id);
  assert.equal(familyIds.length, 9);
  assert.equal(new Set(familyIds).size, 9);
  for (const id of catalogIds) {
    assert.ok(familyIds.includes(id), `Missing engine ${id} in ENGINE_FAMILIES`);
  }

  assert.equal(getEngineMetaById('crt').family.id, 'light');
  assert.equal(getEngineMetaById('halftone').family.id, 'composition');
  assert.equal(getEngineMetaById('video').family.id, 'motion');
});

test('Explore catalog presets apply cleanly to real studio state and cover all collections', () => {
  const base = createDefaultStudioState();
  const validEngines = new Set(getAllFamilyEngineIds());

  assert.ok(EXPLORE_PRESETS.length >= 12);
  for (const preset of EXPLORE_PRESETS) {
    assert.ok(validEngines.has(preset.engine), `Invalid engine ${preset.engine}`);
    const applied = preset.apply(base);
    assert.equal(applied.activeEngine, preset.engine);
  }

  // Every collection filter except 'all' returns at least one real preset
  for (const col of EXPLORE_COLLECTIONS) {
    const filtered = filterExplorePresets(col.id);
    assert.ok(filtered.length > 0, `Collection ${col.id} should not be empty`);
  }

  const searchHits = filterExplorePresets('all', 'halftone');
  assert.ok(searchHits.length >= 2);
});

test('Project management logic sanitizes names, duplicates cleanly, sorts by recency, and round-trips JSON backups', () => {
  assert.equal(sanitizeProjectName('   '), 'Untitled Study');
  assert.equal(sanitizeProjectName('  Editorial   Portrait  '), 'Editorial Portrait');

  const existing = ['Portrait Study', 'Portrait Study (Copy)'];
  assert.equal(buildDuplicateProjectName('Portrait Study', existing), 'Portrait Study (Copy 2)');
  assert.equal(buildDuplicateProjectName('New Work', existing), 'New Work (Copy)');

  const now = 1_700_000_000_000;
  assert.equal(formatRelativeTimestamp(now - 10_000, now), 'Just now');
  assert.equal(formatRelativeTimestamp(now - 5 * 60_000, now), '5m ago');
  assert.equal(formatRelativeTimestamp(now - 3 * 3_600_000, now), '3h ago');

  const state = createDefaultStudioState();
  const p1: SavedProject = {
    id: 'p1',
    name: 'Older Study',
    createdAt: now - 5000,
    updatedAt: now - 5000,
    engine: 'classic',
    mediaName: 'a.png',
    mediaType: 'image',
    naturalWidth: 640,
    naturalHeight: 480,
    canvasWidth: 640,
    canvasHeight: 480,
    thumbnailDataUrl: 'data:image/jpeg;base64,abc',
    sourceImageDataUrl: null,
    state,
  };
  const p2: SavedProject = {
    ...p1,
    id: 'p2',
    name: 'Newer Luminous',
    updatedAt: now,
    engine: 'luminous',
  };

  const ordered = filterProjects([p1, p2], '');
  assert.equal(ordered[0].id, 'p2');
  assert.equal(filterProjects([p1, p2], 'luminous').length, 1);

  const json = serializeProjectBackup(p2);
  const restored = parseProjectBackup(json);
  assert.ok(restored);
  assert.equal(restored!.name, 'Newer Luminous');
  assert.equal(restored!.engine, 'luminous');
  assert.equal(parseProjectBackup('not-json'), null);
});
