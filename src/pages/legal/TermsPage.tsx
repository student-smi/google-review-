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
    id: 'acceptance',
    title: 'Accepting these terms',
    body: (
      <p>
        These terms apply to your use of loctimize.in, the Loctimize (ReviewQR) dashboard, customer review pages, QR
        codes and standees, and our Chrome extension (together, the "service"). By creating an account or using the
        service you agree to these terms and to our <Link to="/privacy" className="text-blue-700 hover:underline">Privacy Policy</Link>.
        If you use the service for a business, you confirm you are allowed to act for that business.
      </p>
    )
  },
  {
    id: 'service',
    title: 'What the service does',
    body: (
      <p>
        Loctimize helps a business invite its customers to leave genuine Google reviews through a QR code or standee, and
        gives the owner tools to read and reply to reviews, create Google Business Profile posts, manage branches and
        teams, and view scan statistics. Some features use AI to suggest text. Features and limits depend on your plan
        and may change over time.
      </p>
    )
  },
  {
    id: 'accounts',
    title: 'Your account',
    body: (
      <ul>
        <li>Give accurate information and keep your sign-in details safe. You are responsible for activity in your account.</li>
        <li>You are responsible for the team members you invite and the roles you give them.</li>
        <li>You must be at least 18 years old to create an owner account.</li>
      </ul>
    )
  },
  {
    id: 'google',
    title: 'Connecting Google Business Profile',
    body: (
      <p>
        When you connect your Google Business Profile, you allow Loctimize to read your listings and reviews and to
        publish replies and posts that you choose to publish. Use of Google services is also subject to Google's own
        terms and policies. You can disconnect at any time from the dashboard or from your Google Account settings.
      </p>
    )
  },
  {
    id: 'review-rules',
    title: 'Fair review rules',
    body: (
      <>
        <p>
          Reviews must be honest and must follow{' '}
          {ext('https://support.google.com/contributionpolicy/answer/7400114', "Google's policies for user-generated content")}.
          Loctimize is built so that every customer goes straight to the business's real Google review page, whatever
          they thought of their visit. When using the service you agree <strong>not</strong> to:
        </p>
        <ul>
          <li>write, buy or arrange fake reviews, or post reviews about your own business;</li>
          <li>offer discounts, gifts or any reward in exchange for a review;</li>
          <li>send only happy customers to Google, or try to stop unhappy customers from posting ("review gating");</li>
          <li>pressure a customer to choose a particular star rating or change what they wrote.</li>
        </ul>
        <p>We may suspend accounts that break these rules.</p>
      </>
    )
  },
  {
    id: 'ai-content',
    title: 'AI-suggested text',
    body: (
      <p>
        AI drafts are suggestions only and can contain mistakes. A customer always reviews, edits and posts their own
        review. As an owner, you are responsible for any reply or post you choose to publish, so read it before you do.
      </p>
    )
  },
  {
    id: 'no-guarantees',
    title: 'No ranking guarantees',
    body: (
      <p>
        Loctimize does not control Google. We do not promise any number of reviews, any rating, or any position in Google
        Search or Maps. Google may filter or remove reviews or posts under its own policies.
      </p>
    )
  },
  {
    id: 'payments',
    title: 'Plans and payments',
    body: (
      <ul>
        <li>Paid plans, standees and other products are charged at the price shown on your quote or invoice, plus applicable taxes.</li>
        <li>Payments are made by UPI or bank transfer. Access to paid features may be paused if a payment is overdue.</li>
        <li>Refunds, if any, are as stated on your invoice or as agreed with us in writing.</li>
      </ul>
    )
  },
  {
    id: 'acceptable-use',
    title: 'Acceptable use',
    body: (
      <ul>
        <li>Do not use the service for anything unlawful, misleading or harmful, or to harass anyone.</li>
        <li>Do not try to access other users' data, break our security, or overload the service.</li>
        <li>Do not copy, resell or reverse-engineer the service except where the law allows it.</li>
      </ul>
    )
  },
  {
    id: 'your-content',
    title: 'Your content',
    body: (
      <p>
        You keep ownership of the content you add, such as your logo, business details, replies and posts. You allow us
        to store, process and display it only as needed to run the service for you. You confirm you have the right to use
        the content you upload.
      </p>
    )
  },
  {
    id: 'third-parties',
    title: 'Third-party services',
    body: (
      <p>
        The service relies on third parties such as Google and Cloudflare. We are not responsible for their availability
        or for changes they make that affect the service.
      </p>
    )
  },
  {
    id: 'termination',
    title: 'Suspension and ending the service',
    body: (
      <p>
        You can stop using the service at any time and ask us to delete your account. We may suspend or close an account
        that breaks these terms, harms other users, or is required to be closed by law. Where reasonable, we will tell
        you first.
      </p>
    )
  },
  {
    id: 'disclaimer',
    title: 'Disclaimer and limitation of liability',
    body: (
      <>
        <p>
          The service is provided "as is" and "as available". We work hard to keep it running, but we do not promise it
          will always be available or error-free.
        </p>
        <p>
          To the extent the law allows, Loctimize is not liable for indirect or consequential losses, such as lost profits
          or reputation, and our total liability for any claim is limited to the amount you paid us in the three months
          before the claim.
        </p>
      </>
    )
  },
  {
    id: 'law',
    title: 'Governing law',
    body: (
      <p>
        These terms are governed by the laws of India. Courts at Ahmedabad, Gujarat have jurisdiction over any dispute,
        subject to any rights you have under consumer protection law.
      </p>
    )
  },
  {
    id: 'changes',
    title: 'Changes to these terms',
    body: (
      <p>
        We may update these terms. We will change the effective date above and, for important changes, tell signed-in
        users in the dashboard or by email. Continuing to use the service means you accept the updated terms.
      </p>
    )
  },
  {
    id: 'contact',
    title: 'Contact',
    body: <p>Questions about these terms? Email {mail}.</p>
  }
];

export default function TermsPage() {
  return (
    <LegalLayout
      title="Terms of Service"
      documentTitle="Terms of Service | Loctimize"
      intro={<p>Please read these terms before using Loctimize. They explain your rights and responsibilities and ours.</p>}
      sections={sections}
    />
  );
}
