import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  buildValidatedRunPayload,
  MAX_TITLE_LENGTH,
  SavedThermalRun,
  sortThermalRunsDesc,
  ThermalRunInput,
  validateRunTitle,
} from '../thermal/cloudValidation';
import { fmt, PRESETS } from '../thermal/solver';

export interface CloudRunsPanelProps {
  user: User | null;
  authReady: boolean;
  profileReady: boolean;
  authBusy: boolean;
  authError: string | null;
  currentSnapshot: Omit<ThermalRunInput, 'uid' | 'title'> | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onLoadRun: (run: SavedThermalRun) => void;
  onNotify: (text: string) => void;
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: unknown }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export const CloudRunsPanel: React.FC<CloudRunsPanelProps> = ({
  user,
  authReady,
  profileReady,
  authBusy,
  authError,
  currentSnapshot,
  onSignIn,
  onSignOut,
  onLoadRun,
  onNotify,
}) => {
  const [runs, setRuns] = useState<SavedThermalRun[]>([]);
  const [runsLoading, setRunsLoading] = useState(false);
  const [titleInput, setTitleInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const uid = user?.uid ?? null;

  useEffect(() => {
    if (!authReady || !profileReady || !uid) {
      setRuns([]);
      setRunsLoading(false);
      return;
    }

    setRunsLoading(true);
    const collectionPath = `users/${uid}/runs`;
    const runsQuery = query(
      collection(db, 'users', uid, 'runs'),
      where('uid', '==', uid),
      limit(25)
    );

    const unsubscribe = onSnapshot(
      runsQuery,
      (snapshot) => {
        const next: SavedThermalRun[] = snapshot.docs.map((snap) => {
          const d = snap.data();
          return {
            id: snap.id,
            uid: String(d.uid ?? uid),
            title: String(d.title ?? 'Untitled Run'),
            preset: d.preset,
            material: d.material,
            source: d.source,
            power: Number(d.power),
            fraction: Number(d.fraction),
            cooling: Number(d.cooling),
            ambient: Number(d.ambient),
            width: Number(d.width),
            height: Number(d.height),
            thickness: Number(d.thickness),
            mesh: Number(d.mesh),
            peakTemp: Number(d.peakTemp),
            avgTemp: Number(d.avgTemp),
            coolingImpact: Number(d.coolingImpact),
            peakGradient: Number(d.peakGradient),
            createdAtMs: toMillis(d.createdAt),
            updatedAtMs: toMillis(d.updatedAt),
          };
        });
        setRuns(sortThermalRunsDesc(next));
        setRunsLoading(false);
      },
      (error) => {
        setRunsLoading(false);
        try {
          handleFirestoreError(error, OperationType.LIST, collectionPath);
        } catch (wrapped) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );

    return unsubscribe;
  }, [authReady, profileReady, uid]);

  if (fatalError) {
    throw fatalError;
  }

  const handleSaveRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!user || !profileReady || !currentSnapshot) return;

    const validated = buildValidatedRunPayload({
      ...currentSnapshot,
      uid: user.uid,
      title: titleInput,
    });
    if (!validated.ok) {
      setFormError(validated.error);
      return;
    }

    const collectionPath = `users/${user.uid}/runs`;
    setSaving(true);
    try {
      await addDoc(collection(db, 'users', user.uid, 'runs'), {
        ...validated.value,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTitleInput('');
      onNotify(`Saved "${validated.value.title}" to Firebase ✓`);
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.CREATE, collectionPath);
      } catch (wrapped) {
        setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRenameSubmit = async (run: SavedThermalRun) => {
    setEditError(null);
    if (!user) return;

    const titleCheck = validateRunTitle(editTitle);
    if (!titleCheck.ok) {
      setEditError(titleCheck.error);
      return;
    }
    if (titleCheck.value === run.title) {
      setEditingId(null);
      return;
    }

    const docPath = `users/${user.uid}/runs/${run.id}`;
    setBusyId(run.id);
    try {
      await updateDoc(doc(db, 'users', user.uid, 'runs', run.id), {
        title: titleCheck.value,
        updatedAt: serverTimestamp(),
      });
      setEditingId(null);
      onNotify(`Renamed run to "${titleCheck.value}" ✓`);
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, docPath);
      } catch (wrapped) {
        setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteRun = async (run: SavedThermalRun) => {
    if (!user) return;
    const docPath = `users/${user.uid}/runs/${run.id}`;
    setBusyId(run.id);
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'runs', run.id));
      if (editingId === run.id) setEditingId(null);
      onNotify(`Deleted "${run.title}"`);
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, docPath);
      } catch (wrapped) {
        setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    } finally {
      setBusyId(null);
    }
  };

  const suggestedPlaceholder = currentSnapshot
    ? `${PRESETS[currentSnapshot.preset]?.label ?? 'Custom'} · ${currentSnapshot.power}W · ${currentSnapshot.cooling}% cool`
    : 'e.g. Laptop 85W High Cooling';

  return (
    <section className="viz-card cloud-card" id="cloud-runs" aria-labelledby="cloudRunsHeading">
      <div className="viz-title">
        <div>
          <div className="card-kicker" style={{ marginBottom: 4 }}>
            Cloud archive / Firestore
          </div>
          <h4 id="cloudRunsHeading">Saved thermal runs</h4>
        </div>
        {user ? (
          <div className="cloud-user-bar">
            <span className="cloud-user-name">{user.displayName || 'Signed in'}</span>
            <button
              type="button"
              className="secondary-btn cloud-mini-btn"
              onClick={onSignOut}
              disabled={authBusy}
            >
              Sign out
            </button>
          </div>
        ) : (
          <span className="legend">CLOUD SYNC</span>
        )}
      </div>

      {!authReady ? (
        <p className="cloud-empty">Checking workspace session…</p>
      ) : !user ? (
        <div className="cloud-signed-out">
          <p className="cloud-empty" style={{ margin: 0 }}>
            Sign in with Google to save your thermal configurations, compare past runs, and reload them from any device.
          </p>
          {authError && (
            <p className="cloud-error" role="alert">
              {authError}
            </p>
          )}
          <button
            type="button"
            className="run cloud-signin-btn"
            onClick={onSignIn}
            disabled={authBusy}
          >
            <span>{authBusy ? 'Signing in…' : 'Sign in with Google'}</span>
            <span>↗</span>
          </button>
        </div>
      ) : (
        <>
          <form className="cloud-save-form" onSubmit={handleSaveRun} noValidate>
            <div className="cloud-input-group">
              <label htmlFor="cloudRunTitle" className="cloud-field-label">
                Run label
              </label>
              <input
                id="cloudRunTitle"
                type="text"
                className="cloud-text-input"
                maxLength={MAX_TITLE_LENGTH}
                placeholder={suggestedPlaceholder}
                value={titleInput}
                onChange={(e) => {
                  setTitleInput(e.target.value);
                  if (formError) setFormError(null);
                }}
                disabled={saving || !profileReady}
              />
            </div>
            <button
              type="submit"
              className="run cloud-save-btn"
              disabled={saving || !profileReady || !currentSnapshot}
            >
              <span>{saving ? 'Saving…' : 'Save current run'}</span>
              <span>↑</span>
            </button>
          </form>

          {formError && (
            <p className="cloud-error" role="alert">
              {formError}
            </p>
          )}

          {runsLoading ? (
            <p className="cloud-empty">Loading saved runs…</p>
          ) : runs.length === 0 ? (
            <p className="cloud-empty">
              No saved runs yet. Tune the controls on the left, give this setup a label, and save it to your cloud archive.
            </p>
          ) : (
            <ul className="cloud-run-list" aria-label="Saved thermal runs">
              {runs.map((run) => {
                const isEditing = editingId === run.id;
                const isBusy = busyId === run.id;
                const presetLabel = PRESETS[run.preset]?.label ?? run.preset;
                return (
                  <li key={run.id} className="cloud-run-item">
                    <div className="cloud-run-main">
                      {isEditing ? (
                        <div className="cloud-rename-row">
                          <label htmlFor={`rename-${run.id}`} className="sr-only">
                            New name for {run.title}
                          </label>
                          <input
                            id={`rename-${run.id}`}
                            type="text"
                            className="cloud-text-input cloud-rename-input"
                            maxLength={MAX_TITLE_LENGTH}
                            value={editTitle}
                            onChange={(e) => {
                              setEditTitle(e.target.value);
                              if (editError) setEditError(null);
                            }}
                            disabled={isBusy}
                          />
                          <button
                            type="button"
                            className="secondary-btn cloud-mini-btn"
                            onClick={() => handleRenameSubmit(run)}
                            disabled={isBusy}
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            className="secondary-btn cloud-mini-btn"
                            onClick={() => {
                              setEditingId(null);
                              setEditError(null);
                            }}
                            disabled={isBusy}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <strong className="cloud-run-title">{run.title}</strong>
                      )}
                      {isEditing && editError && (
                        <span className="cloud-error" role="alert">
                          {editError}
                        </span>
                      )}
                      <div className="cloud-run-meta">
                        <span>{presetLabel}</span>
                        <span>{run.power} W</span>
                        <span>COOL {run.cooling}%</span>
                        <span>PEAK {fmt(run.peakTemp, 1)} °C</span>
                        <span>
                          ΔT {run.coolingImpact >= 0 ? '+' : ''}
                          {fmt(run.coolingImpact, 1)} °C
                        </span>
                      </div>
                    </div>

                    <div className="cloud-run-actions">
                      <button
                        type="button"
                        className="secondary-btn cloud-mini-btn cloud-load-btn"
                        aria-label={`Load ${run.title}`}
                        onClick={() => onLoadRun(run)}
                        disabled={isBusy}
                      >
                        Load
                      </button>
                      <button
                        type="button"
                        className="secondary-btn cloud-mini-btn"
                        aria-label={`Rename ${run.title}`}
                        onClick={() => {
                          setEditingId(run.id);
                          setEditTitle(run.title);
                          setEditError(null);
                        }}
                        disabled={isBusy}
                      >
                        Rename
                      </button>
                      <button
                        type="button"
                        className="secondary-btn cloud-mini-btn cloud-delete-btn"
                        aria-label={`Delete ${run.title}`}
                        onClick={() => handleDeleteRun(run)}
                        disabled={isBusy}
                      >
                        Delete
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
};
