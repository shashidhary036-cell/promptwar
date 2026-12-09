import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  FileText,
  Lock,
  PackageCheck,
  Pencil,
  PlusCircle,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { LostReport } from '../../types/domain';
import { Badge, EmptyState, Modal, StatusPill } from '../../components/ui/Primitives';

export const MyReportsPage: React.FC = () => {
  const { currentUser, lostReports, foundItems, drafts, closeLostReport, editLostReport, deleteLostReport, deleteDraft } = useApp();
  const [searchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as 'lost' | 'found' | 'drafts' | 'closed') || 'lost';
  const [tab, setTab] = useState<'lost' | 'found' | 'drafts' | 'closed'>(initialTab);
  const [editing, setEditing] = useState<LostReport | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editHints, setEditHints] = useState('');

  const myActiveLost = lostReports.filter(
    (r) => (r.ownerId === currentUser.id || currentUser.role === 'student') && r.status !== 'CLOSED' && r.status !== 'RECOVERED'
  );
  const myClosedLost = lostReports.filter(
    (r) => (r.ownerId === currentUser.id || currentUser.role === 'student') && (r.status === 'CLOSED' || r.status === 'RECOVERED')
  );
  const myFound = foundItems;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">My Reports & Saved Drafts</h1>
          <p className="mt-1 text-sm text-slate-500">
            Track active reports, resume offline drafts, or close an item if you found it yourself.
          </p>
        </div>
        <div className="flex gap-2">
          <Link to="/report/lost" className="btn-primary text-xs">
            <PlusCircle className="h-4 w-4" /> New Lost Report
          </Link>
          <Link to="/report/found" className="btn-secondary text-xs">
            <PackageCheck className="h-4 w-4 text-emerald-600" /> New Found Report
          </Link>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { id: 'lost' as const, label: 'Active Lost', count: myActiveLost.length },
          { id: 'found' as const, label: 'Found Submitted', count: myFound.length },
          { id: 'drafts' as const, label: 'Saved Drafts', count: drafts.length },
          { id: 'closed' as const, label: 'Recovered / Closed', count: myClosedLost.length },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all ${
              tab === t.id
                ? 'bg-brand-600 text-white shadow-sm'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
            }`}
          >
            {t.label}
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                tab === t.id ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {t.count}
            </span>
          </button>
        ))}
      </div>

      {tab === 'lost' && (
        <div className="space-y-4">
          {myActiveLost.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-6 w-6" />}
              title="No active lost reports"
              description="Everything accounted for! If something goes missing on campus, submit a private report anytime."
              action={
                <Link to="/report/lost" className="btn-primary text-xs">
                  Report Lost Item
                </Link>
              }
            />
          ) : (
            myActiveLost.map((r) => (
              <div key={r.id} className="card-surface p-5">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-500">{r.trackingCode}</span>
                      <StatusPill status={r.status} />
                      <Badge variant="neutral">{r.category}</Badge>
                      {r.snapshotLocked && (
                        <Badge variant="brand">
                          <Lock className="h-3 w-3" /> Evidence Snapshot Locked
                        </Badge>
                      )}
                    </div>
                    <h3 className="text-base font-bold text-slate-900">{r.title}</h3>
                    <p className="text-xs text-slate-600">{r.description}</p>
                    <p className="text-xs text-slate-500">
                      Zones: <strong>{r.zones.join(', ')}</strong> • Window: {r.lostDateWindow}
                    </p>

                    {r.containedItems && r.containedItems.length > 0 && (
                      <div className="mt-2 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/70">
                        <p className="text-[11px] font-bold uppercase text-slate-500">Contained Bag Items (Partial Recovery)</p>
                        <div className="mt-1.5 flex flex-wrap gap-2">
                          {r.containedItems.map((ci) => (
                            <Badge key={ci.id} variant={ci.status === 'RECOVERED' ? 'emerald' : 'amber'}>
                              {ci.name}: {ci.status}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap gap-2">
                    {r.status === 'MATCH_FOUND' && (
                      <Link to="/matches" className="btn-primary py-2 text-xs">
                        View Match
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(r);
                        setEditName(r.title);
                        setEditDesc(r.description);
                        setEditHints(r.sealedProofHints);
                      }}
                      className="btn-secondary py-2 text-xs"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => closeLostReport(r.id)}
                      className="btn-secondary py-2 text-xs"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Close
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteLostReport(r.id)}
                      className="btn-secondary py-2 text-xs text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'found' && (
        <div className="space-y-4">
          {myFound.length === 0 ? (
            <EmptyState
              icon={<PackageCheck className="h-6 w-6" />}
              title="No found items submitted yet"
              description="Found someone’s belonging on campus? Drop it at the nearest Security Desk and log it in 15 seconds."
              action={
                <Link to="/report/found" className="btn-primary text-xs">
                  Report Found Item
                </Link>
              }
            />
          ) : (
            myFound.map((f) => (
              <div key={f.id} className="card-surface p-5">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-brand-700">{f.assetTagCode}</span>
                      <StatusPill status={f.custodyStatus} />
                      <Badge variant="emerald">EXIF Stripped</Badge>
                    </div>
                    <h3 className="mt-1.5 text-sm font-bold text-slate-900">
                      {f.colorFamily} {f.category} — Found at {f.foundZone}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Custody Desk: {f.custodyDeskName} ({f.shelfBinCode}) • Logged {f.foundAt}
                    </p>
                  </div>
                  {f.depositSlaDueAt && <Badge variant="rose">{f.depositSlaDueAt}</Badge>}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'drafts' && (
        <div className="space-y-4">
          {drafts.length === 0 ? (
            <EmptyState
              icon={<Clock className="h-6 w-6" />}
              title="No saved drafts"
              description="Whenever you click Save Draft—or submit while offline in a basement lab—your unfinished report is safely stored here."
              action={
                <Link to="/report/lost" className="btn-secondary text-xs">
                  Start a Report
                </Link>
              }
            />
          ) : (
            drafts.map((d) => (
              <div key={d.id} className="card-surface flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge variant={d.type === 'LOST' ? 'rose' : 'emerald'}>{d.type} DRAFT</Badge>
                    <Badge variant="neutral">{d.category}</Badge>
                    <span className="text-xs text-slate-400">Saved {d.updatedAt}</span>
                  </div>
                  <h3 className="mt-1.5 text-sm font-bold text-slate-900">{d.title}</h3>
                  <p className="text-xs text-slate-500">Paused at Step {d.step + 1} • Persisted locally</p>
                </div>
                <div className="flex gap-2">
                  <Link
                    to={`${d.type === 'LOST' ? '/report/lost' : '/report/found'}?draft=${encodeURIComponent(d.id)}`}
                    className="btn-primary py-2 text-xs"
                  >
                    Resume Draft
                  </Link>
                  <button
                    type="button"
                    onClick={() => deleteDraft(d.id)}
                    className="btn-secondary py-2 text-xs text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'closed' && (
        <div className="space-y-4">
          {myClosedLost.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-6 w-6" />}
              title="No recovered or closed reports yet"
              description="Completed recoveries and closed tickets will appear here for your records."
            />
          ) : (
            myClosedLost.map((r) => (
              <div key={r.id} className="card-surface flex items-center justify-between p-5 opacity-85">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-slate-500">{r.trackingCode}</span>
                    <StatusPill status={r.status} />
                  </div>
                  <h3 className="mt-1 text-sm font-bold text-slate-900">{r.title}</h3>
                  <p className="text-xs text-slate-500">Submitted {r.createdAt}</p>
                </div>
                <Badge variant="emerald">Archived</Badge>
              </div>
            ))
          )}
        </div>
      )}

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`Edit Report ${editing?.trackingCode ?? ''}`}
        subtitle={editing?.snapshotLocked ? 'Private proof clues are locked because an ownership claim is active.' : 'Updates persist directly to PostgreSQL.'}
      >
        {editing && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await editLostReport(editing.id, {
                itemName: editName.trim(),
                description: editDesc.trim(),
                ...(editing.snapshotLocked ? {} : { distinctivePrivateFeatures: editHints.trim() }),
              });
              if (res.ok) setEditing(null);
            }}
            className="space-y-4 text-xs"
          >
            <div>
              <label className="mb-1 block font-bold text-slate-700">Item Name</label>
              <input value={editName} onChange={(e) => setEditName(e.target.value)} className="input-field" required />
            </div>
            <div>
              <label className="mb-1 block font-bold text-slate-700">Description</label>
              <textarea rows={3} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} className="input-field" required />
            </div>
            <div>
              <label className="mb-1 block font-bold text-slate-700">
                Private Proof Hints {editing.snapshotLocked && '(Locked — Active Claim)'}
              </label>
              <textarea
                rows={2}
                value={editHints}
                disabled={editing.snapshotLocked}
                onChange={(e) => setEditHints(e.target.value)}
                className="input-field"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className="btn-secondary text-xs">
                Cancel
              </button>
              <button type="submit" className="btn-primary text-xs">
                Save Changes
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
