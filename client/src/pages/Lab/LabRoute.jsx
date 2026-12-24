import { lazy, Suspense } from 'react';
import { useParams } from 'react-router-dom';

// The workspace brings the code editor and the lab engine, and PostgreSQL
// once it starts, so it loads only when someone opens an exercise.
const LabWorkspace = lazy(() => import('./LabWorkspace'));

function Loading() {
  return (
    <div className="wrap" aria-busy="true" style={{ paddingBlock: 16 }}>
      <div className="skeleton" style={{ height: 34, width: '40%', marginBottom: 14 }} />
      <div className="skeleton" style={{ height: 'calc(100dvh - var(--topbar-h) - 120px)', minHeight: 420 }} />
    </div>
  );
}

// /lab/:id, or /lab/sandbox.
export default function LabRoute({ sandbox = false }) {
  const { id } = useParams();
  const key = sandbox ? 'sandbox' : id;
  return (
    <Suspense fallback={<Loading />}>
      <LabWorkspace key={key} id={key} />
    </Suspense>
  );
}
