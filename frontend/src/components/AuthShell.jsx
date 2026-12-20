export default function AuthShell({ title, subtitle, children, footer = true }) {
  return (
    <main className="mc-auth-root">
      <div className="mc-auth-layout">
        <section className="mc-auth-story" aria-label="MindCare introduction">
          <a className="mc-auth-brand mc-auth-brand-lockup" href="/" aria-label="MindCare — A calmer you, everyday">
            <img src="/brand/mindcare-lockup.webp" alt="MindCare — A calmer you, everyday" />
          </a>
          <img className="mc-auth-view" src="/landscapes/hills.webp" alt="" />
          <div className="mc-auth-story-copy">
            <h1>Take a moment <em>for yourself.</em></h1>
            <p>Pick up a conversation or start a new one. You can review your saved chats and choose which notes to keep.</p>
          </div>
        </section>
        <section className="mc-auth-panel">
          <div className="mc-auth-mobile-brand"><img className="mc-auth-mobile-mark" src="/brand/mindcare-mark.png" alt="" /><span>MindCare<span className="mc-auth-brand-dot">.</span></span></div>
          <header className="mc-auth-panel-head"><h2>{title}</h2><p>{subtitle}</p></header>
          {children}
          {footer && <p className="mc-auth-professional-note">Need urgent help? In India, Tele-MANAS: <strong>14416</strong>. If you're in immediate danger, contact local emergency services.</p>}
        </section>
      </div>
    </main>
  )
}
