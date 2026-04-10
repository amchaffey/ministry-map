/**
 * @file   Modal.jsx
 * @brief  Reusable modal dialog overlay component.
 *
 * Renders a semi-transparent backdrop over the full viewport with a centered
 * content card. Clicking the backdrop dismisses the modal; clicking inside
 * the card does not (via event propagation control).
 *
 * This is a "controlled" component — it has no internal open/closed state.
 * The parent decides whether to render it at all. When the parent wants to
 * close the modal it simply stops rendering `<Modal>`, which unmounts it and
 * destroys any state inside it. This is the React idiom for conditional UI:
 * render nothing rather than hide with CSS.
 *
 * @param {string}    title    - Heading text displayed in the modal header
 * @param {function}  onClose  - Called when the user clicks the backdrop or ✕
 * @param {ReactNode} children - Content rendered inside the card body
 */
export default function Modal({ title, onClose, children }) {
  return (
    // Backdrop: fixed positioning covers the entire viewport regardless of scroll.
    // `onClick={onClose}` lets clicking anywhere outside the card dismiss it.
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)',
               display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50 }}
      onClick={onClose}
    >
      {/* Card: e.stopPropagation() prevents clicks inside the card from
          bubbling up to the backdrop's onClick handler. In the DOM event
          model, events bubble from the target element up through all ancestors
          by default — stopPropagation cuts the chain at this node. */}
      <div
        style={{ background: '#fff', borderRadius: 12, padding: 24, width: '92%', maxWidth: 440,
                 maxHeight: '85vh', overflow: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3 style={{ margin: 0, fontSize: 18, fontFamily: "'Newsreader',serif", color: '#2a2520' }}>{title}</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#888' }}>✕</button>
        </div>
        {/* `children` is a special React prop — whatever JSX is nested between
            <Modal>…</Modal> tags in the parent appears here. Equivalent to a
            generic slot or template parameter. */}
        {children}
      </div>
    </div>
  );
}
