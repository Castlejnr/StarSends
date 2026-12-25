export default function Loading() {
  return (
    <main aria-busy="true" aria-label="Loading">
      <div className="skel skel-line" style={{ width: "40%" }} />
      <div className="skel skel-h1" />
      <div className="skel skel-line" />
      <div className="skel skel-card" />
      <div className="skel skel-card" />
      <div className="skel skel-btn" />
    </main>
  );
}
