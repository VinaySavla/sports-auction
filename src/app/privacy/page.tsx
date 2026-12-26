import { PolicyPage } from "@/components/policy-page";
export const metadata = {
  title: "Privacy Policy — Sports Auction",
  alternates: { canonical: "/privacy" },
};
export default function Privacy() {
  return (
    <PolicyPage title="Privacy Policy">
      <p>
        This notice explains how the auction organizer uses player and
        organizer information for the Sports Auction auction website.
      </p>
      <section>
        <h2>Information used for the tournament</h2>
        <p>
          Registration information may include your name, gender, date of birth,
          contact details, resident area, playing category and styles,
          photograph, registration responses and payment-verification details.
          Historical cricket statistics and auction results are used to present
          players and record team selections.
        </p>
      </section>
      <section>
        <h2>What spectators can see</h2>
        <p>
          Public profiles may show a player’s name, photograph, gender, area,
          playing category, styles and statistics. Public results show the
          selected team and auction points. Team profiles may show the team logo
          and owner’s name and photograph.
        </p>
        <p>
          Phone numbers, email addresses, birth dates, relative names,
          payment-verification fields and private WhatsApp group links are
          restricted to the organizer. Please contact the organizer if a public
          detail needs correction or removal.
        </p>
      </section>
      <section>
        <h2>Why this information is used</h2>
        <p>
          Information is used to administer registration, verify participation,
          run the physical auction, record selections, publish tournament
          profiles and results, and respond to participant questions. The
          organizer must confirm permission before publishing personal profiles
          and photographs.
        </p>
      </section>
      <section>
        <h2>WhatsApp and service providers</h2>
        <p>
          Selection messages are sent only when messaging is enabled and
          permission has been recorded. Meta’s WhatsApp Cloud API processes
          the recipient’s number and message content to send the confirmation.
        </p>
        <p>
          Hosting providers process data needed to run the website. Externally
          hosted photographs, including Google Drive images, may be loaded from
          their hosting providers. Those providers may process connection
          details under their own policies.
        </p>
      </section>
      <section>
        <h2>Cookies and security</h2>
        <p>
          Organizer sign-in uses an essential session cookie lasting up to eight
          hours. Logging out ends that session. The site currently has no
          advertising or optional analytics cookies.
        </p>
        <p>
          Connection information and security logs are used to protect the site
          and diagnose failures. Login attempts are limited per connection.
          Access to private registration details and backups is restricted.
        </p>
      </section>
      <section>
        <h2>Retention and requests</h2>
        <p>
          The organizer retains information needed to run the tournament, answer
          event queries and maintain appropriate records. Historical results and
          statistics may be kept for tournament records. Restricted backup
          copies follow the backup retention policy and may retain earlier
          copies until rotation.
        </p>
        <p>
          You can request access to your information, a copy, correction,
          removal, withdrawal of messaging permission, or raise a privacy
          concern by contacting the organizer. Include
          your name and player number so the organizer can identify the record.
          The organizer may need to verify your identity before handling a
          request and will explain any information that must be retained for an
          applicable purpose or legal obligation.
        </p>
      </section>
    </PolicyPage>
  );
}
