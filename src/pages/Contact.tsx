import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import "./Information.css"; // the faces strip and text blocks are shared with the Information page (adjust the path if needed)
import "./Contact.css";
import { track } from "../lib/track";
import { useSeo } from "../components/useSeo";
import PrivacyOverlay from "./PrivacyOverlay";

const EMAIL = "hamdiyaalhassan66@gmail.com";
const PHONE = "+233 54 330 9548";

// same five heads as the Figma strip, same images as the Information page
const FACES = [
  { id: "a", src: "face-purple.webp" },
  { id: "b", src: "face-red.webp" },
  { id: "c", src: "face-lime.webp" },
  { id: "d", src: "portrait-burgundy.webp", sticker: "" },
];

const SOCIALS = [
  { label: "LinkedIn", href: "https://www.linkedin.com/in/hamdiya-alhassan-03094b218/" },
  { label: "Instagram", href: "https://www.instagram.com/____de.e____/" },
  { label: "X", href: "https://x.com/deee__ya" },
  { label: "Framer", href: "https://www.framer.com/@ham-diya/" },
];

// one block: grey label on the left, the values on the right (same as the Information page)
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="information__block">
      <h2 className="information__label">{label}</h2>
      <div className="information__list">{children}</div>
    </section>
  );
}

// forgets the cookie answer, removes GA cookies and reloads so the banner asks again
const resetConsent = () => {
  try {
    localStorage.removeItem("analytics-consent");
  } catch {}
  document.cookie.split("; ").forEach((c) => {
    const name = c.split("=")[0];
    if (!name.startsWith("_ga")) return;
    const expired = `${name}=; Max-Age=0; path=/`;
    document.cookie = expired;
    document.cookie = `${expired}; domain=.${location.hostname}`;
  });
  location.reload();
};

// the phone number copies on click
function Phone({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      track("phone_copy");
      setDone(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setDone(false), 1500);
    } catch {
      /* clipboard blocked: nothing to do */
    }
  };

  return (
    <button type="button" className="contact__phone" onClick={copy} aria-label={`Copy ${value}`}>
      <span>{value}</span>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M13.9987 1.33337C14.1755 1.33337 14.3451 1.40361 14.4701 1.52864C14.5951 1.65366 14.6654 1.82323 14.6654 2.00004V11.3334C14.6654 11.5102 14.5951 11.6798 14.4701 11.8048C14.3451 11.9298 14.1755 12 13.9987 12C13.8219 12 13.6523 11.9298 13.5273 11.8048C13.4023 11.6798 13.332 11.5102 13.332 11.3334V2.66671H4.66536C4.48855 2.66671 4.31898 2.59647 4.19396 2.47145C4.06894 2.34642 3.9987 2.17685 3.9987 2.00004C3.9987 1.82323 4.06894 1.65366 4.19396 1.52864C4.31898 1.40361 4.48855 1.33337 4.66536 1.33337H13.9987ZM1.33203 14V4.66671C1.33203 4.4899 1.40227 4.32033 1.52729 4.1953C1.65232 4.07028 1.82189 4.00004 1.9987 4.00004H11.332C11.5088 4.00004 11.6784 4.07028 11.8034 4.1953C11.9285 4.32033 11.9987 4.4899 11.9987 4.66671V14C11.9987 14.1769 11.9285 14.3464 11.8034 14.4714C11.6784 14.5965 11.5088 14.6667 11.332 14.6667H1.9987C1.82189 14.6667 1.65232 14.5965 1.52729 14.4714C1.40227 14.3464 1.33203 14.1769 1.33203 14Z"
          fill="currentColor"
        />
      </svg>
      <span className="contact__copied" aria-live="polite">{done ? "Copied" : ""}</span>
    </button>
  );
}

export default function Contact() {
  const [privacy, setPrivacy] = useState(false);
  useSeo("Contact Hamdiya Alhassan | Hire a UI/UX Designer", "Get in touch with Hamdiya Alhassan for freelance UI/UX design, product design and Framer website projects.", "/contact");

  return (
    <main className="contact information">
      <h1 className="information__intro">
        Let’s make something together. Reach out for projects, collaborations or just to say hi.
      </h1>

      <div className="information__faces" aria-hidden="true">
        <div className="information__track">
          {[...FACES, ...FACES, ...FACES].map((f, i) => (
            <div className={`face face--${f.id}`} key={i}>
              <img src={`/information/${f.src}`} alt="" draggable={false} decoding="async" loading="eager" fetchPriority="low" />
              {f.sticker && <img className="face__sticker" src={`/information/${f.sticker}`} alt="" draggable={false} decoding="async" />}
            </div>
          ))}
        </div>
      </div>

      <div className="information__sections">
        <Row label="Reach me">
          <a className="contact__link" href={`mailto:${EMAIL}`} onClick={() => track("email_click", { section: "reach_me" })}>{EMAIL}</a>
          <Phone value={PHONE} />
        </Row>

        <Row label="For collaborations">
          <a className="contact__link" href={`mailto:${EMAIL}?subject=Collaboration`} onClick={() => track("email_click", { section: "collaboration" })}>{EMAIL}</a>
        </Row>

        <Row label="Start a project">
          <a className="contact__link" href={`mailto:${EMAIL}?subject=Project%20enquiry`} onClick={() => track("email_click", { section: "start_project" })}>{EMAIL}</a>
        </Row>

        <Row label="Socials">
          {SOCIALS.map((s) => (
            <a key={s.label} href={s.href} target="_blank" rel="noopener noreferrer" onClick={() => track("social_click", { network: s.label })}>
              {s.label}
            </a>
          ))}
        </Row>

        <section className="information__block">
          <h2 className="information__label">CV</h2>
          <div className="information__copy information__cv">
            <a className="ibtn" href="/Hamdiya-Alhassan-CV.pdf" download="Hamdiya-Alhassan-CV.pdf" onClick={() => track("cv_download")}>
              <span>Download my CV</span>
            </a>
          </div>
        </section>
      </div>

      <div className="contact__foot">
        <div>
          <button type="button" className="contact__phone contact__link" onClick={resetConsent}>Cookies</button>
          <button type="button" className="contact__phone contact__link" aria-haspopup="dialog" onClick={() => setPrivacy(true)}>Privacy</button>
        </div>
        <p>© 2026 Hamdiya Alhassan</p>
      </div>

      {privacy && <PrivacyOverlay onClose={() => setPrivacy(false)} />}
    </main>
  );
}