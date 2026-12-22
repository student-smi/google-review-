import { Link } from 'react-router-dom';
import { LegalLayout, LEGAL_CONTACT_EMAIL, type LegalSection } from './LegalLayout';

const mail = <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className="text-blue-700 hover:underline">{LEGAL_CONTACT_EMAIL}</a>;
const ext = (href: string, label: string) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="text-blue-700 hover:underline">
    {label}
  </a>
);

const sections: LegalSection[] = [
  {
    id: 'who-we-are',
    title: 'Who we are',
    body: (
      <p>
        Loctimize (also called ReviewQR) is an online service for local businesses in India. It lets a business show a QR
        code or standee to its customers so they can write a genuine Google review, and gives the business owner tools to
        read and reply to their Google reviews, create Google Business Profile posts and improve their local presence. In
        this policy, "we", "us" and "Loctimize" mean the operator of loctimize.in, and "you" means anyone who uses the
        service. You can reach us at {mail}.
      </p>
    )
  },
  {
    id: 'information-we-collect',
    title: 'Information we collect',
    body: (
      <>
        <p><strong>Business owners and their team members</strong></p>
        <ul>
          <li>
            <strong>Account details:</strong> when you sign in with Google we receive your name, email address, profile
            picture and Google account ID. If you sign up with email, we store your email and a hashed form of your password, never the password itself.
          </li>
          <li>
            <strong>Business details you enter:</strong> business and branch names, category, address, city, phone,
            WhatsApp number, social links, logo, cover image, brand colours, review highlights ("chips") and your Google
            review link.
          </li>
          <li>
            <strong>Google Business Profile data</strong> (only if you choose to connect it — see section 3): your
            Business Profile account and location names and IDs, your reviews (reviewer display name, star rating, review
            text and date), your replies, and the posts you create or publish through Loctimize.
          </li>
          <li>
            <strong>Public Google Maps information:</strong> using the Google Places API we look up public details of your
            listing, such as its name, address, category, rating and public reviews. If you use our Chrome extension, it
            reads the public reviews shown on the Google Maps or Search page you open and sends them to your Loctimize
            dashboard.
          </li>
          <li>
            <strong>Billing details:</strong> plan, invoice and payment records. Payments are made by you through UPI or
            bank transfer; we do not collect or store card numbers or bank login details.
          </li>
        </ul>

        <p><strong>Customers who scan a business's QR code</strong></p>
        <ul>
          <li>
            No sign-in is needed. The mood, highlights and any words you type or speak are sent to our server only to
            write a review draft for you. <strong>We do not store your draft or your words.</strong> We keep only
            anonymous counts (for example the language chosen and the length of the draft).
          </li>
          <li>
            When you use the voice ("Speak") button, speech is turned into text by your browser's built-in speech service
            (for example Google or Apple), not by Loctimize.
          </li>
          <li>
            For each scan we record the device type (mobile, tablet or desktop), the referring page and the time, so the
            business can see how many people scanned its code.
          </li>
          <li>
            Your review is posted by you, on Google, under your own Google account. Loctimize never posts a customer
            review on anyone's behalf.
          </li>
        </ul>

        <p><strong>Everyone</strong></p>
        <ul>
          <li>
            <strong>Enquiry form:</strong> if you contact us from the website we store your company name, contact person,
            mobile number, email and message.
          </li>
          <li>
            <strong>Security logs:</strong> your IP address is used to limit abuse of our AI features. It is kept for at
            most one hour.
          </li>
        </ul>
      </>
    )
  },
  {
    id: 'google-user-data',
    title: 'How we use Google user data',
    body: (
      <>
        <p>
          When you click "Connect Google Business Profile", Google asks you to allow Loctimize to manage your business
          listings (the <code className="rounded bg-slate-100 px-1 text-[13px]">business.manage</code> permission), along
          with your basic profile and email. We use this access only for the features you use in your dashboard:
        </p>
        <ul>
          <li>showing your Business Profile accounts and locations so you can pick the right branch;</li>
          <li>reading your Google reviews so you can see them in one place and draft replies;</li>
          <li>posting a reply to a review — only when you press the button to publish it;</li>
          <li>publishing a Google Business Profile post — only when you press the button to publish it.</li>
        </ul>
        <p>
          We never reply, post, edit or delete anything on your Business Profile without you asking for it in the
          dashboard. We do not use Google user data for advertising, and we do not sell it.
        </p>
      </>
    )
  },
  {
    id: 'limited-use',
    title: 'Google API Services: Limited Use disclosure',
    body: (
      <>
        <p>
          Loctimize's use and transfer to any other app of information received from Google APIs will adhere to the{' '}
          {ext('https://developers.google.com/terms/api-services-user-data-policy', 'Google API Services User Data Policy')},
          including the Limited Use requirements. In particular:
        </p>
        <ul>
          <li>we use Google user data only to provide and improve the user-facing features described in section 3;</li>
          <li>we do not transfer it to others, except as needed to provide those features (see section 6), to comply with law, or as part of a merger or sale with notice to you;</li>
          <li>we do not use it to serve advertisements, and we do not sell it;</li>
          <li>
            no person at Loctimize reads it unless you ask us to (for example for support), it is needed for security or
            to investigate abuse, or the law requires it;
          </li>
          <li>we do not use Google user data to train or improve general-purpose AI or machine-learning models.</li>
        </ul>
      </>
    )
  },
  {
    id: 'ai',
    title: 'AI features',
    body: (
      <>
        <p>
          Loctimize uses AI (Cloudflare Workers AI) to draft customer reviews, owner replies and Google posts. The text
          needed for a draft — for example a customer's chosen highlights, or the review you want to reply to — is sent to
          the AI only to produce that draft. It is not used to train AI models.
        </p>
        <p>
          AI drafts are suggestions. A customer always edits and posts their own review on Google, and an owner always
          reviews a reply or post before choosing to publish it. Our AI is instructed to use only what the customer
          actually said and never to invent details.
        </p>
      </>
    )
  },
  {
    id: 'sharing',
    title: 'Who we share information with',
    body: (
      <>
        <p>We do not sell personal information. We share it only with:</p>
        <ul>
          <li>
            <strong>Cloudflare</strong>, which hosts our website, database and AI processing;
          </li>
          <li>
            <strong>Google</strong>, when we call Google APIs on your behalf (sign-in, Business Profile, Places);
          </li>
          <li>
            <strong>your own team</strong>: people you invite to your business account can see the data their role allows;
          </li>
          <li>authorities, if the law requires it or to protect the rights and safety of our users or others.</li>
        </ul>
      </>
    )
  },
  {
    id: 'storage-security',
    title: 'Storage and security',
    body: (
      <p>
        Data is stored on Cloudflare's infrastructure and sent over encrypted HTTPS connections. Every request is checked
        so that an account can reach only its own businesses, and team access is limited by role. No system is perfectly
        secure, but we work to protect your information and will tell affected users about a breach as the law requires.
      </p>
    )
  },
  {
    id: 'retention-deletion',
    title: 'How long we keep data and how to delete it',
    body: (
      <ul>
        <li>
          <strong>Google access:</strong> we keep your Google access token only while your Business Profile is connected.
          Clicking "Disconnect" in the dashboard deletes it from our database. You can also remove Loctimize's access at
          any time from {ext('https://myaccount.google.com/permissions', 'your Google Account permissions page')}.
        </li>
        <li>
          <strong>Business data:</strong> when you delete a business, its branches, QR codes, synced reviews, reply drafts,
          posts and statistics are deleted with it.
        </li>
        <li>
          <strong>Your whole account:</strong> email {mail} from your registered email address and we will delete your
          account and its data within 30 days, except records we must keep by law (such as invoices).
        </li>
        <li>
          <strong>Customer drafts:</strong> not stored. <strong>IP addresses for abuse limits:</strong> up to 1 hour.
        </li>
      </ul>
    )
  },
  {
    id: 'cookies',
    title: 'Cookies and local storage',
    body: (
      <p>
        We use your browser's local storage to keep you signed in, remember your language and keep a guest ID if you try
        the dashboard without an account. Google's sign-in script is loaded when you sign in or connect Google. We do not
        use advertising or cross-site tracking cookies.
      </p>
    )
  },
  {
    id: 'your-rights',
    title: 'Your rights',
    body: (
      <p>
        Under India's Digital Personal Data Protection Act, 2023 and other applicable laws, you can ask to see, correct
        or delete your personal data, withdraw consent (for example by disconnecting Google), and raise a grievance. Write
        to {mail}; we reply within 30 days.
      </p>
    )
  },
  {
    id: 'children',
    title: 'Children',
    body: <p>The owner dashboard is meant for people aged 18 or over. We do not knowingly collect data from children.</p>
  },
  {
    id: 'changes',
    title: 'Changes to this policy',
    body: (
      <p>
        If we change this policy we will update the effective date above, and for important changes we will tell signed-in
        users in the dashboard or by email. See also our <Link to="/terms" className="text-blue-700 hover:underline">Terms of Service</Link>.
      </p>
    )
  },
  {
    id: 'contact',
    title: 'Contact and grievances',
    body: <p>For privacy questions, data requests or complaints, email {mail}.</p>
  }
];

export default function PrivacyPage() {
  return (
    <LegalLayout
      title="Privacy Policy"
      documentTitle="Privacy Policy | Loctimize"
      intro={
        <p>
          This policy explains what information Loctimize collects, how we use it — including data we receive from Google
          when you connect your Google Business Profile — and the choices you have.
        </p>
      }
      sections={sections}
    />
  );
}
