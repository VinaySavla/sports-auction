import { PolicyPage } from "@/components/policy-page";
export const metadata = {
  title: "Terms of Use — Sports Auction",
  alternates: { canonical: "/terms" },
};
export default function Terms() {
  return (
    <PolicyPage title="Terms of Use">
      <p>
        This website presents Sports Auction players, teams and auction results for the
        tournament organized by the auction organizer.
      </p>
      <section>
        <h2>The auction</h2>
        <p>
          Bidding takes place at the physical event. This website records
          organizer-confirmed selections and provides a public view. It does not
          accept online bids or process payments. Auction points are tournament
          points, not a payment balance on this website.
        </p>
        <p>
          Male and female auctions are separate. Each starts with an icon
          round, followed by a players round. Every team must acquire one icon
          before the players round starts. Icon selections use the same team
          budget and count within the squad. The organizer confirms team counts,
          squad sizes, points and eligibility rules before bidding begins.
        </p>
      </section>
      <section>
        <h2>Records and corrections</h2>
        <p>
          Public results reflect the organizer’s recorded event decisions and
          may be corrected. If you believe a player detail or selection is
          wrong, contact the organizer. A delayed page update or interrupted
          connection does not change the physical event’s confirmed result.
        </p>
      </section>
      <section>
        <h2>Participation and photographs</h2>
        <p>
          Registration, eligibility, fees, cancellations and event disputes
          follow the tournament rules communicated by the organizer. Provide
          accurate information and only photographs or logos that you have
          permission to share. Viewing a public photograph does not grant
          permission to reuse it outside the tournament.
        </p>
      </section>
      <section>
        <h2>Using the website</h2>
        <p>
          Organizer access is restricted to authorized people. Do not attempt
          unauthorized access, interfere with the auction service or obtain
          private registration information. Public information should be used
          responsibly and with respect for participants.
        </p>
      </section>
      <section>
        <h2>Questions and privacy</h2>
        <p>
          For tournament questions or concerns, contact the organizer. Read the
          Privacy Policy for information about player profiles, cookies and
          personal-data requests.
        </p>
      </section>
    </PolicyPage>
  );
}
