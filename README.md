# Mijn Herstel

Nederlandstalige, installeerbare PWA voor drie stoplichten, oefeningen en zelfobservatie. De statische app staat in `app/`. Er is geen bundler en de frontend laadt geen externe bibliotheken. Hashnavigatie en relatieve paden werken onder het subpad van GitHub Pages.

## Starten en publiceren

- Voor lokale ontwikkeling: voer `python -m http.server 3000 --directory app` uit vanuit de repository.
- Voor GitHub Pages: publiceer de inhoud van `app/` via de Pages-workflow. Kies in GitHub onder Settings → Pages de bron **GitHub Actions**. Open daarna de door de deployment gerapporteerde URL.
- Op Samsung: open die URL in Chrome, open ⋮, kies **App installeren** of **Toevoegen aan startscherm** en bevestig. Open de app één keer online zodat de offline bestanden beschikbaar zijn.
- Verhoog de cacheversie in `app/sw.js` bij een release die bestanden van de offline schil verandert.

## Gebruikersstromen

1. **Vandaag**: beantwoord vragen over signalen, haalbaarheid en verloop voor een gewogen kleurvoorstel, of kies zelf de kleuren. Voeg optioneel omstandigheden of een lokale notitie toe. Sla op en bekijk één advies op basis van de zwaarste kleur of het ingestelde stoplicht.
2. **Herstel**: kies een oefening, stel duur en beginspanning in, start, stop desgewenst eerder en registreer eindspanning. Eindkleuren zijn optioneel. Het programma wijzigt met de actuele kleur en het soort dag.
3. **Inzicht**: bekijk de laatste dag, zeven dagen of dertig dagen. Een dag zonder checks heeft geen kleur. Kies een aparte exportperiode en zet optioneel de notities aan. PDF loopt via de afdrukfunctie van het toestel, CSV en JSON worden lokaal gemaakt.
4. **Instellingen**: pas stoplichtsignalen en werkdagen aan. Een datum kan op Vandaag apart worden gemarkeerd. Synchronisatie en meldingen worden pas actief na instelling.

## Architectuur en gegevens

`herstel_entries` bevat afzonderlijke, door een UUID geïdentificeerde checks, oefeningen en versies van week- en adviesinstellingen. De app schrijft lokaal eerst. Herhaalde uploads van hetzelfde record zijn idempotent. Verbindingsherstel probeert wachtende records automatisch opnieuw. Bij uitval blijft de lokale registratie toegankelijk. De service worker bewaart alleen de statische appbestanden. Notities worden voor een upload verwijderd. Aangepaste signalen en thema worden lokaal opgeslagen.

Supabase-project `mijn-herstel` gebruikt een eigen database in Frankfurt. De frontend bevat de publiceerbare sleutel. RLS beperkt registraties en pushabonnementen tot de ingelogde eigenaar. De activeringstabel en verzendlog zijn voor servergebruik. De Edge Function gebruikt een eenmalige, willekeurige code en creëert een synthetisch, niet-routeerbaar account met een willekeurig wachtwoord. Er wordt geen e-mail verstuurd. De persoonsgegevens bestaan uit gepseudonimiseerde registraties en technische metadata zoals IP-adres, sessiegegevens, tijdzone en pushadres. Een ingevulde notitie en JSON-bestand zijn privé en worden lokaal onversleuteld bewaard.

Een code kan maar één keer worden gebruikt. De browsersessie blijft op dat toestel en wordt ververst zolang die geldig is. Bij verlies van browsergegevens kan een versleutelde back-up lokaal worden geïmporteerd. Eerder gemaakte JSON-back-ups blijven importeerbaar. De versleutelde back-up herstelt geen oude cloudidentiteit. Voor een nieuw cloudaccount kan de beheerder een nieuwe activatiecode genereren. Activeer synchronisatie op de definitieve URL wanneer je die als vaste app wilt gebruiken. Gebruik het menu Gegevens en privacy om het gekoppelde Supabase-account en de bijbehorende tabellen via cascade te wissen. Platformlogboeken en providerback-ups volgen de bewaartermijnen van de provider.

## Web Push

De browser legt na toestemming een abonnement vast. Supabase Cron roept iedere minuut een met HMAC en een korte geldigheidsduur beveiligde Edge Function aan. Het schema gebruikt de tijdzone van het toestel en houdt rekening met werk-, vrije en hersteldagen, het tijdvenster, pauzeren en uitstellen. De server verstuurt per gepland slot maximaal één melding. Een service worker toont op Android een algemene tekst. Dagelijkse ondersteuning kan als afzonderlijk herstelmoment worden ingepland. De frontend heeft geen achtergrondtimer nodig voor herinneringen.

`supabase/schema.sql`, `supabase/account.sql`, `supabase/network-access.sql`, `supabase/authorized-accounts.sql` en `supabase/cron.sql` leggen de inrichting vast. De Edge Functions staan in `supabase/functions/`. Gebruik Supabase Vault voor de VAPID- en Cron-geheimen. Plaats uitsluitend een hash van een willekeurige activeringscode in `herstel_activation`. Houd de projectspecifieke originlijst van beide functies bij als een domein wijzigt. De domeinen voor pushbestemmingen zijn beperkt tot de toegestane aanbieders. Chrome voor Android gebruikt FCM.

## Acceptatie en controles

- `tests/smoke.cjs` test de mobiele viewport, drie stoplichten, advies, stoppen, meting, inzichten, export, wissen, back-up terugzetten en offline herladen en registreren.
- `tests/backend.mjs` test de live database met twee wegwerpaccounts, inclusief eigenaarstoegang, geweigerde toegang, accountwissen en afscherming van notities en geheimen.
- `tests/push-worker.cjs` controleert met een gesimuleerd push-event of de service worker een neutrale systeemmelding toont.
- `tests/sync.cjs` controleert de offline wachtrij na opnieuw verbinden en probeert Web Push in Chromium. Gebruik afzonderlijke testactivatiecodes.
- Installeer voor de browsertests Playwright 1.58.2. Geef desgewenst `CHROMIUM` en `APP_URL` op. Voor backendtests achter een HTTPS-proxy ondersteunt Node 24 `--use-env-proxy`.
- Verifieer op de echte Samsung installatie, openen zonder netwerk, meldingen na sluiten van de app en weergave op het vergrendelscherm. Android-meldingsinstellingen, batterijbeheer en browserbeleid bepalen mede de aflevering. Een PWA kan het sluiten van de app overbruggen, maar een geforceerde stop van de browser kan meldingen tegenhouden.


### Stoplicht en doseren

De samenvatting gebruikt de zwaarste ingevulde kleur. Bij alleen groen en een open gebied blijft de totaalkleur open. Oranje blijft zichtbaar als signaal om iets te wijzigen voordat de belasting verder oploopt. Rood krijgt voorrang wanneer andere gebieden groen of oranje zijn. Bij gelijke kleuren geldt de ingestelde voorkeur. De kleuren komen uit zelfobservatie. De gewichten en grenzen in de app zijn praktische ontwerpregels.

De acties sluiten aan bij signalen herkennen, vroeg aanpassen, taken verdelen en rust vóór uitputting. De gekozen omstandigheden verfijnen de oefening, bijvoorbeeld geluid bij mentale belasting of een pijnlijke houding bij oranje lichamelijk. De gebruiker kan na een oefening de check opnieuw doen.

- [Ergotherapie Nederland, stoplichtmethode](https://ergotherapie.nl/wp-content/uploads/2024/11/Module-5-Behandelen-en-begeleiden.pdf#page=16)
- [Royal College of Occupational Therapists, managing energy](https://www.rcot.co.uk/learn-about-occupational-therapy/ot-advice/lift-up/energy)


### Werkdag en herstel

Op Vandaag opent **Werkdag en herstel** een lokaal overzicht. Een werkblok kun je achteraf opslaan met alleen hoe het na het werk ging. Een andere datum, aanpassing, meting tijdens of vóór het werk en ochtendcheck zijn optioneel. Je kunt één aanpassing registreren en een persoonlijk als-dan-plan bewaren. Het werkoverzicht bevat alleen de expliciet gekozen aanpassingen die als behulpzaam zijn gemarkeerd. Het toont een voorbeeld en downloadt een tekstbestand. Datums, scores, stoplichtkleuren, signalen en notities staan buiten dit bestand.

Een Supabase-account voor herinneringen schakelt het synchroniseren van het logboek niet in. Bij bestaande accounts blijft de eerdere keuze geldig. Uitschakelen stopt nieuwe synchronisaties. Gegevens die eerder zijn gesynchroniseerd blijven op de server tot het account wordt gewist. Het verwerken van werkdaggegevens is lokaal, ook bij ingeschakelde logboeksynchronisatie.

Nieuwe back-ups zijn lokaal versleuteld met AES-256-GCM. De sleutel is afgeleid uit de wachtwoordzin via PBKDF2-SHA-256 (600.000 iteraties), met willekeurige salt en IV per bestand. Houd de wachtwoordzin apart en kies een lange unieke zin. De back-up bevat geen account- of pushtokens. De versleuteling geldt voor het back-upbestand; het actieve logboek blijft op het toestel beschikbaar in browseropslag.

### Eigen webadres

De huidige GitHub Pages-site heeft nog geen eigen domein. Scheiding van andere sites op hetzelfde GitHub Pages-hostname vereist een eigen domein of subdomein. De overstap vereist een werkende versleutelde back-up vóór de domeinwijziging, een aangepaste CORS-origin in de Edge Functions en heractivering van push op het nieuwe webadres. Houd het oude adres beschikbaar tot lokale gegevens zijn overgezet. Verwijder daarna oude lokale browsergegevens pas na verificatie van de teruggezette back-up.

Gebruik **Instellingen → Gegevens en privacy → Gegevens wissen → Registraties wissen** om opnieuw te beginnen. Dit wist checks, notities, herstelmomenten, werkblokken en dagregistraties op het toestel en verwijdert checks en herstelmomenten uit de gekoppelde cloudopslag. Instellingen, het als-dan-plan, het account en de meldingsinstellingen blijven behouden. De app kan losse testinvoer niet automatisch herkennen. Kies deze optie alleen als je alle registraties weg wilt doen.

Onder **Werkdag en herstel** staan ook aparte dagregistraties **Na mijn werkdag** en **Op mijn hersteldag**. Kies per datum wat je ervaart, eventueel hoe de dag verliep en een korte aantekening. Eerdere registraties kun je bekijken of bijwerken. Deze gegevens zijn uitsluitend lokaal, gaan mee in een versleutelde back-up en komen niet in het deelbare werkoverzicht.
