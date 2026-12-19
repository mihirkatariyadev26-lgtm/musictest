export default function LandingPage({ onStartListening, onLogIn }) {
  return (
    <div className="landing-page">
      <header className="landing-nav">
        <a className="brand landing-brand" href="#home" aria-label="synq home">
          <span className="brand-mark small">s</span>
          <span className="brand-name">synq</span>
        </a>
        <nav className="landing-nav-links" aria-label="Main navigation">
          <a href="#why-synq">The feeling</a>
          <a href="#how-it-works">How it works</a>
        </nav>
        <div className="landing-nav-actions">
          <button className="ghost-btn" type="button" onClick={onLogIn}>Log in</button>
          <button className="primary-btn" type="button" onClick={onStartListening}>Start listening</button>
        </div>
      </header>

      <main id="home">
        <section className="landing-hero">
          <div className="landing-hero-copy">
            <p className="eyebrow">A LITTLE CLOSER, ONE SONG AT A TIME</p>
            <h1 className="landing-title">
              Your favorite songs.<br />
              <span>Your favorite person.</span>
            </h1>
            <p className="landing-description">
              Make a room, fill it with songs you love, and press play together.
              For date nights, best-friend rituals, and all the miles in between.
            </p>
            <div className="landing-hero-actions">
              <button className="primary-btn landing-primary" type="button" onClick={onStartListening}>
                Make your first room <span aria-hidden="true">↗</span>
              </button>
              <a className="landing-secondary" href="#how-it-works">
                See how it works <span aria-hidden="true">↓</span>
              </a>
            </div>
            <div className="landing-proof">
              <span className="landing-proof-avatars" aria-hidden="true">
                <span>♡</span>
                <span>♫</span>
              </span>
              <p><strong>Just the two of you.</strong> Always in sync.</p>
            </div>
          </div>

          <div className="landing-art" role="img" aria-label="A warm illustration of a shared music room">
            <div className="landing-sun" />
            <div className="landing-record" aria-hidden="true">
              <span className="landing-record-label">s</span>
            </div>
            <div className="landing-note-card">
              <div className="landing-note-top">
                <span className="landing-note-icon" aria-hidden="true">♫</span>
                <span>TONIGHT'S LITTLE MIX</span>
                <span className="landing-live-dot" />
              </div>
              <div className="landing-note-track">
                <span className="landing-track-number">01</span>
                <span className="landing-track-line"><i /></span>
              </div>
              <div className="landing-note-track shorter">
                <span className="landing-track-number">02</span>
                <span className="landing-track-line"><i /></span>
              </div>
              <div className="landing-note-bottom">
                <span className="landing-eq" aria-hidden="true"><i /><i /><i /><i /></span>
                Playing together <span>♥</span>
              </div>
            </div>
            <span className="landing-art-caption">SOMEWHERE BETWEEN YOUR PLACE & MINE</span>
          </div>
        </section>

        <section className="landing-feelings" id="why-synq">
          <div className="landing-section-heading">
            <p className="eyebrow">MORE THAN A PLAYLIST</p>
            <h2>Make listening feel like <em>being there.</em></h2>
          </div>
          <div className="landing-feature-grid">
            <article className="landing-feature">
              <span className="landing-feature-icon">♡</span>
              <h3>A room for your person</h3>
              <p>Make a private listening room and invite one person to join your little corner of the internet.</p>
            </article>
            <article className="landing-feature">
              <span className="landing-feature-icon">♫</span>
              <h3>One shared soundtrack</h3>
              <p>Add songs from either playlist and keep the queue, playback, and next track in sync.</p>
            </article>
            <article className="landing-feature">
              <span className="landing-feature-icon">☏</span>
              <h3>Stay in the moment</h3>
              <p>Talk while a song plays, send a message, and make the quiet miles feel a little shorter.</p>
            </article>
          </div>
        </section>

        <section className="landing-how" id="how-it-works">
          <div className="landing-how-intro">
            <p className="eyebrow">SIMPLE AS PRESSING PLAY</p>
            <h2>Your next little ritual starts here.</h2>
            <p>Bring your favorite songs. We’ll bring the room.</p>
          </div>
          <ol className="landing-steps">
            <li><span>01</span><div><h3>Save a few songs</h3><p>Start with the ones you already love.</p></div></li>
            <li><span>02</span><div><h3>Make a room for two</h3><p>Share the room code with your person.</p></div></li>
            <li><span>03</span><div><h3>Listen in sync</h3><p>Press play, talk, and add to the queue together.</p></div></li>
          </ol>
        </section>

        <section className="landing-cta">
          <span className="landing-cta-heart" aria-hidden="true">♡</span>
          <p className="eyebrow">THE SONGS SOUND BETTER TOGETHER</p>
          <h2>Save them a song.</h2>
          <button className="primary-btn landing-primary" type="button" onClick={onStartListening}>
            Start your shared soundtrack <span aria-hidden="true">↗</span>
          </button>
        </section>
      </main>

      <footer className="landing-footer">
        <a className="brand landing-brand" href="#home" aria-label="synq home">
          <span className="brand-mark small">s</span>
          <span className="brand-name">synq</span>
        </a>
        <span>Made for the people you send songs to.</span>
      </footer>
    </div>
  )
}
