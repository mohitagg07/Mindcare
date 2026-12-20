import { useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Menu, X } from 'lucide-react'
import LegalNotice from '../components/LegalNotice'
import './Landing.css'
import './LandingHero.css'

const places = [
  { photo: 'lake', title: 'By the water', alt: 'A small cabin at the edge of a still mountain lake' },
  { photo: 'hills', title: 'Above the mist', alt: 'Low clouds drifting over green hills' },
  { photo: 'forest', title: 'Under the trees', alt: 'Afternoon light falling through a canopy of leaves' },
]

const examples = [
  { mode: 'Just listen', reply: 'It sounds like you finally have a quiet minute, but your mind is still at work. What’s been following you home?' },
  { mode: 'Explore', reply: 'When you think about tomorrow, which part takes up the most space in your head?' },
  { mode: 'Next step', reply: 'Could we pick just one thing for tomorrow morning? Write it down somewhere you’ll see it. The rest can wait until then.' },
  { mode: 'Reflect', reply: 'You want to rest, and part of you is trying to get a head start on tomorrow. Does that sound about right?' },
]

function Landscape() {
  const [index, setIndex] = useState(0)
  const place = places[index]
  const move = amount => setIndex(i => (i + amount + places.length) % places.length)
  return (
    <figure className="mc-landscape" aria-label="Quiet places">
      <img key={place.photo} src={'/landscapes/' + place.photo + '.webp'} alt={place.alt}
        width="1250" height="833" fetchpriority="high" />
      <figcaption>
        <span aria-live="polite"><small>0{index + 1} / 03</small> {place.title}</span>
        <button type="button" aria-label="Previous photograph" onClick={() => move(-1)}><ArrowLeft size={19} /></button>
        <button type="button" aria-label="Next photograph" onClick={() => move(1)}><ArrowRight size={19} /></button>
      </figcaption>
    </figure>
  )
}

function Preview() {
  const [selected, select] = useState(0)
  return (
    <section id="approach" className="mc-spread mc-demo" aria-labelledby="mc-demo-title">
      <div>
        <p className="mc-overline">A sample conversation</p>
        <h2 id="mc-demo-title">What would help <em>right now?</em></h2>
        <p>Choose a response style to see how the same conversation can go in four different directions.</p>
        <div className="mc-choices" role="group" aria-label="Try a conversation style">
          {examples.map(({ mode }, i) => (
            <button key={mode} type="button" aria-pressed={selected === i} onClick={() => select(i)}>{mode}</button>
          ))}
        </div>
      </div>
      <div className="mc-transcript">
        <h3>You</h3>
        <p>Work’s over but I keep running through tomorrow’s to-do list. I just want to switch off.</p>
        <h3>MindCare</h3>
        <p aria-live="polite">{examples[selected].reply}</p>
        <small className="mc-preview-followup">This example is prewritten. Nothing here is sent or saved.</small>
      </div>
    </section>
  )
}

const questions = [
  ['Can I change how MindCare responds?', 'Yes. You can switch styles at any point in a chat. Ask to be heard, explore a question, find a practical next step or reflect on what you’ve said.'],
  ['What happens to my messages?', 'Chats are saved to your account. MindCare sends your message and relevant context to Groq to generate a reply. You can delete conversations and manage saved notes separately in your profile.'],
  ['Where does the guidance come from?', 'MindCare can search a small collection of wellness resources. When a reply cites one, open View source to read the summary and find the page in the original PDF. AI can make mistakes.'],
  ['Can MindCare diagnose me?', 'No. Check-ins are optional screening questionnaires. Discuss health concerns with a qualified professional. MindCare cannot provide emergency help or contact someone on your behalf.'],
]

export default function Landing({ onGetStarted, onSignIn }) {
  const [open, setOpen] = useState(false)
  const [legalView, setLegalView] = useState('')
  const toggle = useRef(null)
  return (
    <>
    <div className="mc-landing" id="top">
      <header className="mc-header-inner" onKeyDown={event => {
        if (event.key === 'Escape' && open) { setOpen(false); toggle.current?.focus() }
      }}>
        <a className="mc-wordmark" href="#top" onClick={() => setOpen(false)}>
          <img src="/brand/mindcare-mark.png" alt="" width="40" height="40" />MindCare
        </a>
        <button ref={toggle} type="button" className="mc-menu" aria-label="Menu" aria-controls="mc-nav"
          aria-expanded={open} onClick={() => setOpen(value => !value)}>{open ? <X /> : <Menu />}</button>
        <nav id="mc-nav" aria-label="Main" className={open ? 'is-open' : ''} onClick={() => setOpen(false)}>
          <a href="#approach">Try an example</a>
          <a href="#how-it-works">How it works</a>
          <a href="#care-and-privacy">Support</a>
        </nav>
        <button type="button" className="mc-login" onClick={onSignIn || onGetStarted}>Sign in <ArrowUpRight size={16} /></button>
      </header>

      <main>
        <section className="mc-hero mc-spread" aria-labelledby="mc-intro">
          <div className="mc-intro">
            <p className="mc-overline">A journal you can talk to</p>
            <h1 id="mc-intro">Give your<br />thoughts a<br />little <em>room.</em></h1>
            <p>Talk through a difficult day, check in on your mood or work out what to do next with MindCare’s AI companion.</p>
            <div className="mc-hero-actions">
              <button type="button" className="mc-primary" onClick={onGetStarted}>Start a conversation <ArrowRight size={18} /></button>
              <a href="#approach">See an example</a>
            </div>
          </div>
          <Landscape />
        </section>

        <Preview />

        <section id="how-it-works" className="mc-spread mc-guide" aria-labelledby="mc-guide-title">
          <img src="/landscapes/forest.webp" alt="Sunlight between tall trees" width="1250" height="833" loading="lazy" />
          <div>
            <p className="mc-overline">How it works</p>
            <h2 id="mc-guide-title">Make it <em>yours.</em></h2>
            <ol>
              <li><h3 className="mc-journey-card-title">Begin with a sentence</h3><p>Write what’s on your mind or use a short check-in to get started.</p></li>
              <li><h3>Look at the source</h3><p>Open a citation to see which page MindCare used for a suggestion.</p></li>
              <li><h3>Choose what carries over</h3><p>Review and save a note in chat. You decide whether future replies can use it.</p></li>
            </ol>
          </div>
        </section>

        <section id="care-and-privacy" className="mc-spread mc-support" aria-labelledby="mc-faq-title">
          <div>
            <p className="mc-overline">Support &amp; privacy</p>
            <h2 id="mc-faq-title">Good to <em>know.</em></h2>
            <p>MindCare offers everyday support. If you’re in immediate danger, contact local emergency services.</p>
            <a href="https://dghs.mohfw.gov.in/national-mental-health-programme.php" target="_blank" rel="noreferrer">Support in India <ArrowUpRight size={15} /></a>
          </div>
          <div>
            {questions.map(([question, answer]) => (
              <details key={question} className="mc-faq-item"><summary>{question}</summary><p>{answer}</p></details>
            ))}
          </div>
        </section>
      </main>

      <footer>
        <a href="#top">MindCare ↑</a>
        <button type="button" onClick={() => setLegalView('privacy')}>Privacy notice</button>
        <button type="button" onClick={() => setLegalView('terms')}>Terms of use</button>
        <a href="https://github.com/mohitagg07/Mindcare" target="_blank" rel="noreferrer">GitHub <ArrowUpRight size={14} /></a>
        <button type="button" className="mc-primary" onClick={onGetStarted}>Get started <ArrowRight size={16} /></button>
      </footer>
    </div>
    {legalView && <LegalNotice view={legalView} onClose={() => setLegalView('')} />}
    </>
  )
}
