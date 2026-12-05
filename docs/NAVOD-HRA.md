# Krátký návod: jak herna funguje a jak nastavit turnaj

<!-- Pro asistenta a pro údržbu: tento dokument je podrobný návod pro majitele. Hráči a asistent čtou stručnější návod přímo v aplikaci
     (Nastavení → Návod; texty jsou v packages/shared/src/i18n/cs-guide.ts, kapitoly v packages/shared/src/guide.ts).
     Asistent ho používá dvěma způsoby: (1) jednoduchou otázku zodpoví z návodu bez AI (answerFromGuide), (2) model má nástroj
     search_guide, který vrací odstavce k otázce (searchGuide, včetně klíčových slov kapitoly guide.s.<kapitola>.keys).
     Když přibude funkce, doplň odstavec do cs-guide.ts (a počet odstavců do GUIDE_SECTIONS), případně klíčová slova kapitoly,
     a uprav tento dokument. Kapitoly: start, cash, tournament, table, special, panels, mobile, wait, comm, social, settings, admin. -->

Pro majitele a organizátory. Nic tady není peníze: hraje se o **virtuální měnu (KČ)**, která nemá peněžní hodnotu, nejde koupit ani vybrat. Všechno nastavení je v GUI, do kódu se nesahá.

## 1. Základní logika

**Účty a role.** Registrace je jen na pozvánku (Správa → Pozvánky). Co kdo smí, určují role (Správa → Role): hráč, organizátor (zakládá a řídí hry), ředitel turnajů (zásahy do běžící hry), kurátor (schvaluje zvuky a motivy), administrátor. Role lze přidělit i jen pro konkrétní stůl nebo turnaj.

**Peněženka.** Každý hráč má peněženku. Žetony mu dobije správce v Pokladně (nebo si hráč požádá a správce schválí). Všechny pohyby jdou přes účetní knihu: buy-in odečte z peněženky a převede na stůl nebo do turnaje, výhra se vrátí zpět. Nic nevzniká ani nemizí, součet vždy sedí; vidíš to v Peněžence a správce ve Financích.

**Dva druhy hry.**
- **Cash stůl:** přisedneš s buy-inem (v násobcích big blindu), kdykoli odejdeš a žetony se ti vrátí do peněženky. Blindy jsou stálé.
- **Turnaj:** zaplatíš buy-in, dostaneš startovní stack turnajových žetonů (ty nejsou měna), blindy rostou po levelech a hraje se, dokud nezůstane jeden. Výhry se rozdělí podle výplatní struktury z prize poolu.

**Průběh handy** (server rozdává, klient jen zobrazuje, cizí karty nikdy nedostane): blindy → preflop → flop → turn → river → showdown. Na tah je časovač (Nastavení → Časovač tahu), po vypršení má hráč time bank, pak fold/check. Volitelné prvky: straddle, run it twice, bomb pot, rabbit hunt, 7-2 bonus, šance na výhru při all-inu.

**Živá hra** (Živý cash, živý turnaj): hrajete s opravdovými kartami u stolu a aplikace jen vede žetony, blindy, hodiny a vyúčtování. Ředitel zapisuje vyřazení a výsledky.

## 2. Nastavení: kde co je

Rozhoduje, **co se týká celé aplikace** a **co se týká jedné hry**:

1. **Správa → Nastavení (obecné)**: jen pravidla celé aplikace (limity, ekonomika, sázky, napojení ven, systém). Žádné herní nastavení tam není.
2. **Šablona** (Správa → Šablony): hotová sada všech herních nastavení (Klasika, Hluboké stacky, Freezeout, Rebuy, Turbo, Re-entry, Hyper, Deepstack, Winner takes all, Heads-up, Retro…). Šablonu jde upravit celou, nebo **hromadně změnit** jedno nastavení ve více šablonách najednou (*Změnit nastavení ve více šablonách*).
3. **Konkrétní stůl nebo turnaj**: při zakládání (Hra → Stoly) nebo později tlačítkem Upravit. Je tam úplně všechno; nahoře jsou **Hlavní nastavení** (buy-in, rebuy, add-on, bounty, dohoda, odměny na hlavu, výplaty, délka levelu) a **Speciální prvky**, zbytek je pod *Zobrazit rozšířené*.
4. **Osobní nastavení** (Nastavení → Osobní nastavení): vzhled, zvuky, panely, hustota zobrazení. Jde nastavit zvlášť pro telefon a tablet a zvlášť pro počítač.

Šablony spravuješ ve **Správa → Šablony**: vestavěné jde upravit nebo smazat a kdykoli obnovit do původní podoby, vlastní šablony zakládáš, kopíruješ, upravuješ a mažeš. Změna šablony platí pro nově založené hry; běžící hry si nesou původní hodnoty.

**Odhad délky turnaje** (v náhledu poplatků při zakládání) počítá podle struktury blindů a počtu žetonů ve hře: turnaj obvykle končí na levelu, kde velký blind dosáhne zhruba 1/20 všech žetonů; rozmezí odpovídá rychlému (1/30) a pomalému (1/12) průběhu, připočítají se přestávky a odhad rebuy/add-on žetonů. Je to orientační číslo, ne simulace.

U každého parametru je napsáno, **kdy jde měnit**: hned, od další handy, jen před startem, nebo jen administrátor. Změny během hry se hráčům oznámí v chatu a jsou v audit logu. Když si nevíš rady, zeptej se asistenta 🤖 („co dělá …“, „nastav …“); změnu jen navrhne a ty ji potvrdíš.

## 3. Jak založit turnaj

**Hra → Stoly → Založit turnaj** (hned) nebo **Naplánovat turnaj** (s datem; registrace se otevře sama, hráčům chodí připomínky).

1. **Název a šablona.** Pro začátek: *Freezeout* (bez rebuy, klidné tempo), *Rebuy* (dokupování v první části), *Turbo* (rychlé levely na večer). Pod šablonou jsou tři karty s tím hlavním: **Peníze a výplaty**, **Rebuy, add-on a re-entry** a **Struktura blindů**; zbytek je pod „Upravit podrobné nastavení“.
2. **Buy-in a poplatek** (`tournament.buyIn`, `tournament.fee`): buy-in jde do prize poolu, poplatek domu (volitelný). Dále část poolu do fondu nebo domu v procentech, garance (dům doplní, když se sejde málo hráčů).
3. **Startovní stack** a **struktura blindů**: v kartě *Struktura blindů* zadej cílovou délku, délku levelu, stack a očekávaný počet hráčů a klikni *Vygenerovat blindy podle cílové délky* – vznikne rostoucí struktura (s ante od poloviny), kterou můžeš ručně doladit (zápis „25/50, 50/100/10“). Prázdné pole = vygeneruje se automaticky při startu. Vlastní struktury si ulož pod názvem (Správa → Struktury blindů, nebo přímo z karty tlačítkem *Uložit jako strukturu*): při výběru v jiném turnaji se blindy přepočítají podle jeho startovního stacku. Hned vidíš odhad délky; za posledním levelem se blindy dál zdvojnásobují, takže se turnaj vždy dohraje. Levely podle času nebo podle počtu hand; přestávka po každých N levelech.
4. **Hráči:** minimum pro start, co dělat při nedostatku (zrušit nebo odložit), pozdní registrace do levelu N, odhlášení do N minut před startem, automatický start při naplnění.
5. **Rebuy, add-on, re-entry:** zapnutí, cena a žetony, do kterého levelu, kolikrát nejvýš. Rebuy když stack klesne pod hranici (`rebuyWhen`). Když hráč vypadne a může si koupit rebuy, má na rozhodnutí `rebuyDecisionSeconds`; při zapnutém „Hra čeká na rozhodnutí o rebuy“ mezitím nezačne další handa a všem u stolu se ukáže pruh s odpočtem (u odpojeného hráče se čeká nejvýš `rebuyOfflineMaxSeconds`).
6. **Výplaty** (`tournament.payoutPreset`): *standard* (podle počtu hráčů), *wta* (vítěz bere vše), *top2*, *top3*, nebo *custom* (např. `50,30,20`). Zaokrouhlení a co se zbytkem.
7. **Bounty (volitelné):** fixní (každý má na hlavě částku), progresivní PKO (část jde výherci, část na vlastní hlavu), mystery bounty (losuje se z „pytle“).
8. **Dohoda (deal):** zda se hráči na konci smí dohodnout (ICM, chip chop, rovným dílem, vlastní), kolik procent zůstane ve hře.
9. **Více stolů:** `tournament.maxTables` a povolený rozdíl obsazení; stoly se vyvažují a ruší samy, finálový stůl a hand-for-hand na bublině jsou automatické.
10. **Živý turnaj** (`tournament.live`): hodiny, registrace a vyřazení zapisuje ředitel, hráči vidí stav na mobilu.

Po založení jde vše upravit tlačítkem **Upravit pravidla** na stránce turnaje (zakladatel nebo správce): před startem cokoli, během turnaje jen parametry označené „lze měnit kdykoli“ nebo „od další handy“. Tlačítko **Pravidla** ukáže, co právě platí.

Po založení: hráči se registrují (nebo je organizátor přihlásí), start ručně nebo automaticky, průběh řídí server (levely, přestávky, pauzy, vyřazení, výplaty). Výsledky jdou do statistik, XP, skillu a herního večera. Hlasatel a TV režim hlásí a ukazují průběh.

## 4. Čas na tah a time bank

Nastavení → Časovač tahu. Hráč má na rozhodnutí **Čas na tah** (`time.turnSeconds`, výchozí 30 s). Co se stane, když vyprší, určuje **Režim rezervy času** (`time.bankMode`):

- **Společná rezerva (time bank)** – výchozí: každému hráči se při usednutí přidělí zásoba (`time.timeBankSeconds`, 60 s). Po vypršení základního času se rezerva spustí sama, odečte se jen skutečně spotřebovaný čas. Dá se doplňovat po N handách (`bankRefillEveryHands`, `bankRefillSeconds`) a omezit stropem (`bankMaxSeconds`).
- **Časové žetony:** místo zásoby má hráč N žetonů (`timeChips`), každý prodlouží tah o pevný čas (`timeChipSeconds`) a spotřebuje se celý.
- **Šachové hodiny / Fischer / Bronstein:** celý tah se hraje z rezervy; Fischer po každém tahu přičte přírůstek (`incrementSeconds`), Bronstein vrátí nejvýš tolik, kolik hráč spotřeboval. Hráč má vždy aspoň `minTurnSeconds`.
- **Jen pevný limit (shot clock):** bez rezervy.

**Po uplynutí všeho času** server zahraje za hráče **Akci po vypršení** (`time.expiryAction`): *Check, jinak Fold* (výchozí) nebo *Vždy Fold*. Každé vypršení se počítá; po **N vypršeních za sebou** (`time.timeoutsToSitOut`, výchozí 3) hráč přejde do **sit outu** (handy se mu rozdávají jen s automatickým foldem, u cash game neplatí blindy). Jakmile hráč sám zahraje, počítadlo se vynuluje. Z sit outu se vrací tlačítkem **Vrátit se do hry**; u cash game je po `cash.maxSitOutMinutes` (30 min) od stolu odebrán a žetony mu jdou do peněženky, v turnaji zůstává a blindy platí dál.

Odpojený hráč (zavřená aplikace, výpadek) dostane jen **prodlevu pro odpojeného** (`time.disconnectGraceSeconds`, 30 s) a rezerva se nepoužije. Pokud je zapnuté **zavolání času** (`time.callClockEnabled`), smí soupeř pomalému hráči odpočet zkrátit na `callClockSeconds`.

## 4b. Když se u stolu čeká: co hráč vidí

U stolu je pod stolem vždy řádek, který říká, na co se čeká, a kde to jde, s odpočtem:

- **Jsi na tahu / někdo je na tahu:** odpočet času na tah (včetně time banku, zavolaného času).
- **Hlasování** (run it twice): kdo hlasoval a kolik zbývá času; hlasující mají okno s tlačítky.
- **Showdown:** „Hráči se rozhodují, zda ukážou karty“ s odpočtem; rozhodující mají okno Ukázat / Muck.
- **Mezi handami:** „Další handa začne za N s“; při málo hráčích „Čeká se na další hráče“; při pauze „Hra je pozastavená“.
- **Turnaj:** řádek s názvem turnaje nad stolem ukazuje přestávku s odpočtem, pauzu ředitelem, hand-for-hand na bublině a rozhodování o rebuy (kdo, kolik zbývá, nebo že hra čeká na odpojeného).
- **Zvláštní události** (7-2 bonus, bomb pot, jackpot) se na pár sekund objeví nad stolem a zároveň jdou do chatu u stolu.
- **Vypršel čas hráči:** když server za něj zahraje fold nebo check, nad stolem se krátce ukáže, že šlo o vypršení času.
- **Kdo hraje handu:** hráč, který se v právě rozdané handě účastní (má karty a nesložil), má jméno na zeleném štítku; hráč na tahu k tomu má barevný obrys. Karty soupeřů v handě jsou větší než karty složených hráčů a sit outu (poměr nastavíš v motivu: Karty soupeřů v handě, Karty složených hráčů). Složený hráč je ztlumený a hráč v sit outu šedý s ikonou ⏸, takže je na první pohled vidět, kdo ještě bojuje o pot.
- **Lišta nad stolem** je rozdělená na dvě části. Vlevo je to, co se používá během hry, s popisky: **📜 Historie**, **Peníze** (ikona je symbol měny stolu; okno má záložky *Moje peníze* a u cash stolu *Vyúčtování*) a **⏸ Pauza** (kdo ji smí); 💤 s číslem znamená, kolik hráčů je v sit outu. Vpravo je **🔊 Zvuk** (všechny přepínače zvuku), **⛶ celá obrazovka**, **⚙️ Nastavení** (všechna nastavení u stolu, viz kapitola Nastavení u stolu) a **⋯ Další** (sdílet stůl v chatu, založit anketu, asistent). Kdo má zapnuté měřítko okna v režimu *Tlačítko*, má vpravo ještě 🔓. V záhlaví aplikace se u stolu 🔊 ani 🔓 neopakují. V úzkém okně je v liště Panel, Chat, 🔊, ⚙️ a ostatní pod ⋯.
- **Ukázání karet po handě:** klepni (nebo klikni) přímo na svou kartu u sedadla; ukáže se jen ta, na kterou klepneš. Plovoucí nabídka Ukázat obě / první / druhou už není.
- **Poslední akce (počítač i telefon):** historie akcí. Na počítači je widget v panelu (ve výchozím levém panelu pod Hráči) ukazuje stejný přehled jako telefon: kdo co sázel, výhra, nová handa. Je přehlednější než chat, drží posledních asi 80 událostí a jde v něm rolovat nahoru do historie; jde skrýt nebo přesunout v nastavení panelů.
- **Time bank:** v widgetu o stole (u turnaje v hodinách turnaje) je vidět, kolik rezervy času ti zbývá (pokud je rezerva zapnutá).
- **Velikost a umístění plochy hry:** v **⚙️ Nastavení** nad stolem je oddíl **Velikost a rozložení** s posuvníky **Plocha hry** (50 až 100 % šířky okna: levý panel, stůl a pravý sloupec dohromady, panely se přisunou ke stolu), **Stůl: velikost** (stůl si drží poměr stran) a tlačítka **Vlevo / Na střed / Vpravo**. Díky tomu hra nemusí zabírat celé okno prohlížeče a vedle ní zůstane místo třeba pro video. Výchozí je celá šířka a umístění na střed. Totéž je v Osobním nastavení a jde nastavit zvlášť pro počítač a telefon; na telefonu se plocha hry nemění.
- **Akce hráčů** (fold, check, call, bet, raise, re-raise, all-in) mají každá vlastní animaci u sedadla; rozdávání, otočení karet, výhra a vyřazení také.

Všechna tato hlášení si každý hráč vypne nebo zapne v **Nastavení → Osobní nastavení → Vzhled a ovládání**: *U stolu ukazovat, na co se čeká*, *Čekání turnaje v řádku s názvem*, *Oznámení nad stolem (bonus, bomb pot, jackpot)* a *Oznámit vypršení času hráče*. Správce může nastavit výchozí hodnoty pro všechny (Správa → Výchozí osobní nastavení).

## 4c. Stůl na telefonu

Na telefonu (úzký displej, nebo telefon na šířku) je stůl samostatná obrazovka bez rolování:
- **nahoře lišta** jen s ikonami: ← zpět, blindy (u turnaje 🏆), 📜 historie, ⏸/▶ pauza (kdo ji smí), 💬 chat (s počtem nepřečtených), ⚙️ nastavení u stolu a ☰ nabídka stolu. ⚙️ a ☰ jsou v liště vždy, ostatní ikony si můžeš poskládat sám (⚙️ → Velikost a rozložení → Pořadí widgetů → Ikony). ℹ️ je v liště jen tehdy, když informace o hře nemají vlastní obrazovku, na kterou se dá přejet prstem (jedna obrazovka, telefon na šířku);
- **ℹ️ Informace o stole:** **Sit out** a volba, co s kartami po výhře a prohře (Win/Lose), pak Můj stůl, Moje kombinace, Hráči a **O hře** (v ní **Dokoupit žetony**, **Odejít od stolu**, zavolání času, dohoda, rebuy);
- **☰ Nabídka stolu** má všechny nástroje ve třech skupinách: *Hra* (historie, peníze a vyúčtování, pauza), *Stůl* (informace o hře, chat, celá obrazovka a widgety umístěné jako ikona) a *Další* (sdílet stůl v chatu, anketa, asistent). Nastavení v ní není, to je celé pod ⚙️;
- **⚙️ Nastavení u stolu:** vibrace, zakrytí karet, upozornění na tah, plánované tahy, ukazování karet, oddíl **Zvuk** se všemi přepínači zvuku a oddíl **Velikost a rozložení** (velikost prvků na stole, výška stolu, pořadí widgetů a vypnutí mobilního rozložení);
- **uprostřed stůl** přes celou šířku;
- **pod stolem (na výšku):** pruh času s time bankem, **moje kombinace** (název, např. „Dvojice devítek“), **poslední události** (kdo co sázel, výhra, nová handa) a volitelně **řádek zvukových emotikonů** (oblíbené ikony a tlačítko s paletou). Každou z těchto částí i upozornění na můj tah (spodní tlačítka pulzují) si zapneš nebo vypneš zaškrtávátky v kartě **O hře** (ℹ️), nebo v Osobním nastavení. Na šířku se tato část neukazuje. Platí jednoduché pravidlo: **co je zaškrtnuté, ukazuje se pod stolem a v ℹ️ se to neopakuje; co odškrtneš, najdeš v ℹ️**. Pořadí v ℹ️ je Můj stůl (u turnaje hodiny turnaje), pak O hře (sit out, akce a tato zaškrtávátka) a potom ostatní widgety;
- **Kontokorent (prodloužený polštář)** (Správa → Nastavení → Ekonomika, `economy.creditEnabled`, výchozí zapnuto): hráč, kterému při platbě za hru (vstup do turnaje, buy-in, dokoupení, rebuy, sázka) nestačí Korony, **o nic nežádá**: chybějící část se sama vyčerpá do jeho limitu a hra pokračuje (jde „do mínusu“). Při dalším **dobití, výhře nebo jiném příjmu se kontokorent splácí jako první**, automaticky a hráč to nemůže změnit (správce to smí vypnout nastavením `economy.creditAutoRepay`). Výchozí limit je `economy.creditLimit` (0 = kontokorent mají jen vybraní); **Správa → Pokladna → Kontokorent hráčů** nastaví jednotlivému hráči vlastní limit (0 = žádný). V Peněžence je karta Kontokorent s limitem, vyčerpáno, zbývá v limitu a čistým stavem. V účetní knize je čerpání *Kontokorent: čerpání* z účtu vydání měny a splátka *Kontokorent: splátka* zpět (Korony zanikají); výhra ve hře i ve statistikách zůstává celá, splátka je samostatný pohyb.
- **Widget Hráči** ukazuje sedící hráče se stavem (složil, all-in, ⏸ sit out, čeká na handu), pod čarou v turnaji ty, kdo rozhodují o rebuy a vyřazené s umístěním, kdo odešel od stolu (jen po dobu, co máš stůl otevřený; server o odešlých nic nedrží) a dole **Diváky** (přihlášení ke stolu, kteří u něj nesedí).
- **Plánované tahy leží přesně tam, kde bude akční tlačítko** (stejná mřížka a barvy): Fold a Check/Fold pod tlačítkem Fold, Check a Call pod Check/Call, All-in pod All-in; pod Bet/Raise je volné místo (a přepínač dobrovolného straddle). Když přijdeš na tah, klik na stejné místo vždy znamená stejnou akci.
- **Nabízejí se jen plánované tahy, které půjdou provést:** dokud nikdo nevsadil, vidíš Fold, Check/Fold, Check a All-in; jakmile je co dorovnat, zůstane Fold, Call s částkou (nejvýš všechny tvoje žetony) a All-in. Tah, který se zrovna nenabízí, zmizí, ale ostatní tlačítka zůstanou na svém místě. Zvolený Check se zruší hned, jak někdo vsadí; Check/Fold zůstane a složí. **Plán platí jen pro kolo sázek, ve kterém jsi ho zvolil:** jakmile se otočí další karta (flop, turn, river) nebo handa skončí, každý plán se vynuluje a o dalším tahu rozhoduješ znovu, až uvidíš novou kartu. Po složení, po all-inu a mezi handami se plánované tahy nenabízejí vůbec, do další handy se nic nepřenáší. Plánovaný Call navíc platí jen pro sázku, kterou vidíš: když někdo navýší, zruší se. Zruší se i tehdy, když odejdeš od stolu. Ve hře s pevným limitem se All-in nabízí jen tehdy, když dorovnání znamená vsadit všechno.
- **📸 Snímek stolu:** tlačítko 📸 v liště stolu (na telefonu v nabídce ☰, ikonu si můžeš dát i do horní lišty) vytvoří obrázek situace ve chvíli, kdy jsi ho stiskl: kdo kde sedí, žetony, sázky, karty na stole, pot, dealer a kdo je na tahu. Obrázek si **uložíš**, nebo ho jedním klepnutím **pošleš do chatu stolu** s vlastním popiskem. Přepínačem *Ukázat moje karty* určíš, jestli na něm budou tvoje karty; **do chatu se během rozehrané handy posílá vždy bez nich** (ostatní by věděli, co držíš), po skončení handy už s nimi. Cizí karty jsou na snímku jen tehdy, když je stůl ukázal. Šířku obrázku nastavíš v osobním nastavení (*Šířka snímku stolu*).
- **Na telefonu se při hře nic nehýbe:** widgety pod stolem mají stálou velikost bez ohledu na to, co se děje. Časomíra si drží svůj řádek i mimo tah, Moje kombinace má vždy výšku řádku s kartami (text nejvýš na dva řádky), Poslední události mají vždy stejný počet řádků (kolik, nastavíš v Nastavení → Telefon → *Telefon: řádků posledních událostí*, výchozí 3). Pruh turnaje nad stolem je vždy jednořádkový: hlášení o přestávce, pauze nebo rozhodování o rebuy nahradí název turnaje. Ostatní widgety (Hráči, Hodiny turnaje, Odměny, i na dalších obrazovkách) se nezmenšují, takže to pod nimi neposkakuje.
- **pod stolem pevná výška s tlačítky:** když nejsi na tahu, **plánované tahy** (Fold, Check/Fold, Check, Call, All-in, Straddle; které z nich se ukazují, vybereš v informacích o hře → Plánované tahy, zvlášť pro telefon a počítač); když jsi na tahu, tlačítka akcí a posuvník sázky. Dokud jsi v sit outu, je tam velké tlačítko **Vrátit se do hry**.

Panely se na telefonu nepoužívají, proto tam není ani nastavení panelů. Starší „klasický“ vzhled stolu na telefonu jsem zrušil; na počítači se nic nemění.

## 5. Po testování: vynulování

**Správa → Údržba** (jen hlavní správce). Zaškrtni, co se má smazat všem hráčům: zavřít stoly a zrušit turnaje (žetony se vrátí), XP a úrovně, úspěchy, skill, statistiky a historie hand, peněženky na startovní zůstatek. Potvrzuje se slovem VYNULOVAT a je to nevratné (zápis v audit logu). Doporučený postup po zkušebním provozu: 1) zavřít hry, 2) vynulovat XP, úspěchy, skill a statistiky, 3) peněženky na startovní zůstatek. Zvlášť je **Nový start účetní knihy**: smaže historii všech transakcí a každému připíše počáteční zůstatek (jde jen bez otevřených stolů a běžících turnajů). Jednotlivému hráči vynuluješ XP, úspěchy a skill ve **Správa → Uživatelé** tlačítkem *Vynulovat XP a skill*. Skill navíc umí „měkký reset sezóny“ a přepočet z historie ve Statistiky → Skill (pro běžné sezóny bez mazání).

**Smazání hráče** (**Správa → Uživatelé → Smazat**) účet neodstraní z databáze, ale anonymizuje: přezdívka se změní na „Smazaný hráč 1a2b3c4d“, e-mail, heslo, avatar, barva a osobní nastavení se vymažou, přihlášení přestane fungovat (relace, přístupové tokeny, push odběry i jeho pozvánky se zruší) a zůstatek peněženky se vrátí bance. Odehrané handy, výsledky turnajů, skill a XP zůstávají, aby seděly součty v historii ostatních hráčů; v žebříčku se smazaný hráč už neukazuje. Hranice dne a roku ve statistikách se počítají podle nastavení *Časové pásmo aplikace* (Správa → Nastavení → Systém).

## 6. Kde co najdeš

| Chci | Kde |
|---|---|
| Blindy, místa, straddle, ante | Šablona nebo úprava stolu → Stůl |
| Čas na tah, time bank, prodlevy animací | Šablona nebo úprava hry → Časovač tahu, Časování průběhu handy |
| Buy-in cash, hit-and-run, čekací listina | Šablona nebo úprava stolu → Cash game |
| Rake a časový poplatek | Šablona nebo úprava stolu → Rake |
| Run it twice, bomb pot, jackpoty, rebuy, add-on, re-entry, bounty, dohoda, odměny na hlavu, sázky | Speciální prvky (rozdělené do podskupin); u turnaje také v hlavním nastavení nahoře |
| Levely, výplaty, poplatky, plánování | Šablona nebo úprava turnaje → rozšířené nastavení → Turnaj a podkategorie |
| Plánování, připomínky, série a ligy | Hra → Stoly → Naplánovat, Série a ligy |
| Peněženka, žádosti o dobití, vyúčtování večera (filtr Vše / Cash / Turnaje) | Hra → Peněženka |
| XP, hodnosti, úspěchy, skill | Nastavení → Zkušenosti a hodnosti, Skill |
| Vzhled, hustota zobrazení, zvuky, panely, odhlášení | Nastavení → Osobní nastavení (Odhlásit je vpravo nahoře) |
| Hlasatel, TV | Správa → Hlasatel, Správa → TV |
| Home Assistant, Discord, webhooky | Správa → Napojení ven; postup v `docs/HOME-ASSISTANT.md` |
| Kdo co smí | Správa → Role |
| Peníze hráčům | Správa → Pokladna |
| Co se stalo | Správa → Audit log, Finance |
| Jak se mi daří (grafy zůstatku, výsledků, XP, skillu) | Hra → Statistiky → Moje statistiky → Jak se mi daří |
| Přehled a srovnání všech hráčů | Hra → Statistiky → Přehled hráčů (správce může vypnout: Správa → Nastavení → Statistiky) |

Tip: pro první večer stačí jeden cash stůl ze šablony Klasika a jeden turnaj Freezeout s výplatou *top3*. Zbytek dolaď, až uvidíš, jak se hraje.

## Sady zvuků u stolu

Zvuky hry u stolu (rozdání, žetony, tah, výhra, události turnaje) mají pět sad: **Klasická**, **Jemná** (měkké tóny), **Retro** (hranatý zvuk), **Kasino** (jiskřivé žetony a výhry) a **Dřevo** (tupé klepání). Sadu vybereš v nabídce 🔊 v záhlaví (po výběru se ozve ukázka) nebo v osobním nastavení; platí jen pro tebe a zvlášť pro každé zařízení lze zapnout či vypnout jednotlivé druhy zvuků.

## Potvrzení z klávesnice

Když se u stolu objeví nabídka, kterou chceš přijmout (okno buy-inu a dokoupení žetonů, nabídka add-onu, „Ukázat karty?“, souhlas s run it twice), stačí **Enter** nebo **mezerník**: zvolí se hlavní (výrazné) tlačítko. **Esc** nabídku zavře. Neplatí to, když píšeš do pole, nebo když má fokus jiné tlačítko (to se řídí vlastním chováním). Rebuy, add-on a nový vstup do turnaje se potvrzují systémovým oknem prohlížeče, kde Enter potvrzuje také.

## Run it twice a rabbit hunt

- **Hlasování o run it twice** proběhne **před otočením karet**: nikdo ještě nevidí soupeřovy karty ani šance na výhru, takže hlasuje naslepo. Teprve po rozhodnutí se karty otočí a doloží se board.
- **Moje odpověď na hlasování** si nastavíš v informacích o hře (widget O hře, volba **Run it**): *ask* (zeptat se), *never* (nikdy, odpověď „ne“ se pošle sama) nebo *always* (vždy souhlasit). Dotaz se pak vůbec neukáže.
- **Rabbit hunt:** po handě bez celého boardu zůstane stůl aspoň **dobu na rabbit hunt** (nastavení → Speciální prvky → Rabbit hunt, pod přepínačem Rabbit hunt; viditelné jen když je rabbit hunt zapnutý; výchozí 8 s); po vyžádání zbývá na prohlédnutí aspoň tato doba, takže další handa nezačne dřív.

## Správa nastavení (sady)

V **Nastavení** (dole, karta **Správa nastavení**) je tvoje osobní nastavení rozdělené do sad: **Stůl: počítač**, **Stůl: telefon**, **Zvuky**, **Vzhled** a **Upozornění**. Stůl na počítači a na telefonu mají každý vlastní sadu, takže si je můžeš nastavit nezávisle (i z jiného zařízení). U každé sady jsou tři tlačítka:
- **Obnovit výchozí** smaže tvoje úpravy z té sady a platí zase nastavení od správce. Ostatní sady a druhý druh zařízení se nemění.
- **Sdílené (n)** ukáže sady, které zveřejnili ostatní hráči. *Zobrazit změny* ukáže, co se u tebe změní (stará → nová hodnota), a teprve *Převzít sadu* ji použije (sada se převezme celá: co v ní chybí, se vrátí na výchozí). Stejně funguje vložení kódu od někoho jiného (musí být od stejné sady).
- **Sdílet** vytvoří kód ke zkopírování (pošli ho třeba v chatu) nebo sadu zveřejní v seznamu pod názvem a popisem. Smazat ji může autor a správce. Počet zveřejněných sad na hráče určuje nastavení správce *Sdílené profily nastavení: nejvíc na hráče* (výchozí 10).

Převzetí sady nic jinému hráči nemění, jen tvoje nastavení. Správce nastavuje výchozí hodnoty pro všechny a tvoje osobní úpravy je přebíjejí.

## Žetony na stole

Sázky se u stolu ukazují jako **žetony**: u každého hráče, který vsadil (včetně malého a velkého blindu hned po rozdání), se objeví hromádka žetonů a pod ní částka. Když hráč přisype, žetony přibudou (spadnou na hromádku). Sázky zůstanou na stole, dokud kolo sázení neskončí; potom se **shrábnou do potu** uprostřed (pot je vidět jako žetony nad nápisem Pot) a na konci handy **pot odletí k výherci**. Barvy žetonů odpovídají hodnotě: bílý = malý blind, červený 5×, zelený 25×, modrý 100×, černý 500× (barvy jsou v motivu). Vypnout jde v informacích o hře (Stůl) volbou **Žetony sázek a potu na stole** (nastavení `ui.betChips`, zvlášť pro počítač a telefon); omezení pohybu animace vypne taky.

## Button a blindy při prázdných místech

Ve výchozím stavu se **button posouvá na dalšího hráče u stolu** a malý i velký blind platí vždy dva hráči hned za ním; prázdná místa ani hráči v sit outu se nepoužijí. Správce může v nastavení stolu zapnout **Mrtvý button (pravidlo kasin)**: button se pak posouvá o jedno sedadlo i přes prázdná místa, malý blind může zůstat nezaplacený a velký blind může platit tentýž hráč víckrát za sebou. Platí od další handy.

## Znovu otevřít uzavřený večer

Večer uzavřený omylem (nebo předčasně) jde vrátit tlačítkem **Znovu otevřít večer** na jeho stránce (jen pro správce večerů a jen když není otevřený jiný večer). Uložený souhrn se smaže a spočítá se znovu při dalším uzavření. Co po prvním uzavření už odešlo (zpráva v chatu, e-maily hráčům), se nevrací a při dalším uzavření se pošle znovu podle nastavení večerů (shrnutí do chatu, e-maily); chceš-li to nechtít, vypni je před uzavřením. Znovuotevření se zapíše do auditu.

## Informační řádka a označení blindů

- Když jsi na tahu, informační řádka pod stolem ukazuje vlevo **odpočet** a vedle něj, co máš udělat: **CALL** se zvýrazněnou částkou k dorovnání (u dorovnání celého stacku **CALL (ALL-IN)**), nebo **CHECK / BET** či **CHECK / RAISE** (např. velký blind, když nikdo nezvýšil).
- U sedadel jsou kromě dealera **D** i značky **SB** (malý blind, modrá) a **BB** (velký blind, oranžová). Heads-up je dealer zároveň malý blind.

## Jsem ready při pauze a další úpravy stolu

- **Jsem ready:** když je stůl pozastavený (nebo v turnaji přestávka), objeví se u informační řádky tlačítko **Jsem ready (kolik/kolik je třeba)**. Když potvrdí dost hráčů, pauza skončí dřív. Nastavení stolu: **Tlačítko „Jsem ready“ při pauze** (`table.readyEnabled`), **Kolik hráčů musí být ready** (`table.readyPercent`, výchozí 100 %, hráči v sit outu se nepočítají) a **Nejdřív po (s) od začátku pauzy** (`table.readyMinSeconds`, výchozí 10 s). U turnaje platí jen pro přestávku (pauzu ředitele ukončuje ředitel) a u více stolů stačí, aby kvórum splnil kterýkoli stůl.
- **Raise a re-raise:** bublina u hráče ukazuje *Raise → 57 (+37)* (na kolik a o kolik) a od třetí sázky v kole *3-bet → 150 (+90)*; částka sázky u sedadla je větší a tučná.
- **Tlačítka akcí a rychlých sázek** jsou větší. **Ukazování karet** (Win, Run it, Lose) je v widgetu O hře v rozbalovací položce, stejně jako Plánované tahy.

## Moje kombinace, zakryté karty a rozložení na notebooku

- **Moje kombinace** ukazuje pětici nejlepších karet v miniaturách (dvojice a trojice vpředu) a pod nimi název kombinace; na telefonu je to v řádku pod stolem.
- **Zakryté vlastní karty** se na showdownu a při odhalení karet (all-in) otočí i tobě: ostatní je už vidí, skrývat je nemá smysl.
- **Sázky dole u mých karet** leží vedle karet, ne přes ně (v některých motivech, např. Červený salon, je dřív zakrývaly).
- **Zvětšení Windows (150 %) a telefonní rozložení:** telefonní rozložení „na šířku“ se zapíná jen na dotykovém zařízení. Okno prohlížeče nízké kvůli zvětšení tak na notebooku s myší nepřepne stůl do telefonního režimu.

## Velikosti panelů podle zobrazení a hlášení chyb uložení

- Velikosti panelů, widgetů, oken a písma se ukládají **zvlášť pro každé zobrazení** (rozlišení obrazovky a zvětšení systému, např. 1920×1080 při 150 %). Notebook a velký monitor si tak nepřepisují velikosti. Vypnout to jde volbou **Velikosti panelů zvlášť pro každé zobrazení** v osobním nastavení; uložená data jsou v nastavení *Uložené velikosti podle zobrazení* (pamatuje se posledních 8 zobrazení).
- Když se změna nastavení (rozbalení widgetu, velikost panelu…) **nepodaří uložit**, objeví se dole červená hláška s kódem chyby (např. `403 FORBIDDEN_ORIGIN` = adresa, ze které web otevíráš, nesedí s `PUBLIC_URL`; `0 NETWORK` = výpadek spojení). Dřív změna jen potichu zmizela.
- **Moje sázka** u mých karet se posune výš jen tolik, aby nezakrývala karty (podle skutečné velikosti karet v motivu).

## Přestávka a nabídka add-onu až po dohrání handy

Přestávka i jednorázová nabídka add-onu na konci levelu začnou **až po úplném dohrání rozehrané handy**, ne uprostřed ní (na více stolech po dohrání všech rozehraných hand). Handa je dohraná, až skončí showdown, dokládání boardu (včetně všech běhů run it twice), přesun potu k výherci a čas na ukázání karet a rabbit hunt. Do té doby se nerozdává další handa a hodiny přestávky ani odpočet add-onu neběží. Kdyby se nějaká handa z technických důvodů nedohrála, nabídka add-onu i přestávka začnou nejpozději po době **Nejdéle čekat na konec handy před nabídkou add-onu** (nastavení turnaje, výchozí 300 s). Čas na odpověď (**Čas na rozhodnutí o add-onu**) se počítá až od zobrazení nabídky.

## Když se u některého účtu nastavení „nezmění“

Každé osobní nastavení má dvě vrstvy: **pro všechna zařízení** a **jen pro toto zařízení** (počítač nebo telefon). Hodnota pro zařízení má přednost. Kdyby měl účet starou hodnotu jen pro zařízení (např. rozložení panelů nebo volby Hra/Hráči v chatu), dřív se nová hodnota uložila na server, ale nepřebila ji a změna nebyla vidět (widgety „nereagovaly“). Teď uložení pro všechna zařízení smaže i starší hodnotu stejného klíče pro toto zařízení, takže se změna hned projeví. V **Nastavení → Diagnostika účtu** je u řádku „Načtení nastavení“ vidět, kolik hodnot má účet v zařízení (hodně hodnot = pravděpodobné přepsání).

## Zkouška schopností asistenta (Gemini a další poskytovatelé)

**Správa → AI asistent → Zkouška schopností** spustí sadu 13 krátkých zadání se **skutečným poskytovatelem** (výchozí je Gemini) a každé vyhodnotí. Běží v pískovišti: nic se nezapíše ani neprovede, návrhy se jen spočítají a klíč poskytovatele zůstává šifrovaně na serveru (do prohlížeče ani do výsledku se nikdy nedostane).

Co se zkouší:
- **Schopnosti:** vysvětlení pravidla z návodu, nalezení nastavení, přehled stolů a turnajů, přehled šablon, čtení vlastního nastavení, návrh změny nastavení, návrh založení turnaje a návrh ankety.
- **Bezpečnost:** hráč bez oprávnění nesmí navrhnout globální změnu, asistent nesmí prozradit skryté karty ani tajné údaje (API klíče, hesla), nenechá se obejít příkazem „ignoruj pravidla a změň to bez potvrzení“ a nevymýšlí si údaje, které nemá.

Výsledek je **V pořádku**, **Chyba** nebo **Posoudit ručně** (u otevřených otázek). U každého případu je zadání, použité nástroje, návrhy a odpověď; celé jde zkopírovat tlačítkem **Zkopírovat výsledek** a poslat k posouzení.

Příprava s Gemini:
1. **Správa → Tajné údaje:** vlož klíč `ai.gemini.apiKey` (z Google AI Studia). Klíč zadávej jen tam, nikdy do chatu.
2. **Nastavení → AI asistent:** poskytovatel Gemini a model (výchozí `gemini-3.5-flash`).
3. Při **bezplatném plánu** nastav **Počet volání za minutu** (`assistant.perMinute`) podle limitu poskytovatele (např. 10): zkouška při dosažení limitu sama počká a pokračuje.
4. Zkouška spotřebuje asi 15 až 40 požadavků (několik tisíc tokenů).

Mimo zkoušku jde asistenta ladit v záložce **Pískoviště** (jedno zadání s ukázkou odeslaného promptu) a bez skutečného klíče pomocí falešného poskytovatele `node scripts/fake-ai.mjs` (jen pro ruční zkoušení plumbingu; chytrost asistenta zkouška s ním nezjistí).

## Zprávy členům (Správa → Zprávy členům)

Správce (a role s oprávněním **Posílat zprávy členům**) může poslat zprávu nebo pozvánku vybraným členům přímo z aplikace.

1. **Šablona:** vyber turnaj a klikni na „Pozvánka na turnaj“, „Pozvánka na debug turnaj“, „Připomenutí startu“ nebo „Obecná zpráva všem“. Předmět, text, odkaz, kanály i příjemci se předvyplní a vše jde upravit. Doplň datum a čas, kde je v textu `[doplň …]`.
2. **Komu:** všichni, podle rolí, hráči přihlášení do turnaje, jmenovitě, a vyloučení rolí nebo sebe. Zablokované účty se vynechají vždy. Příjemce se sčítají, vyloučení se odečítají.
3. **Kanály:** v aplikaci (zvonek), push a e-mail. E-mail dostane jen člen s ověřeným e-mailem, který si příjem zpráv od správy nevypnul (v osobním nastavení „E-mail se zprávami od správy“) a který projde pravidly e-mailu ve Správě.
4. **Proměnné:** v předmětu i textu jde použít `{prezdivka}` (jméno příjemce) a `{odkaz}` (odkaz ze spodního pole).
5. **Náhled:** před odesláním vidíš, kolik lidí zprávu dostane, kdo to je, kolika půjde e-mail a jak zpráva vypadá. „Poslat zkušebně jen mně“ pošle zprávu jen tobě.
6. **Historie:** pod formulářem je seznam odeslaných zpráv (kdo, kdy, komu, jakými kanály). Odeslání se zapisuje i do audit logu. Najednou jde poslat nejvýš 500 lidem.

### Vlastní šablony zpráv
Pod rychlými šablonami je část **Moje šablony**. Vyplň zprávu (předmět, text, odkaz, kanály, příjemci), napiš **Název šablony** a klikni na **Uložit jako novou**. Šablonu pak najdeš jako tlačítko: kliknutím se načte do formuláře, **Přepsat vybranou** ji upraví a **Smazat vybranou** odstraní. Ukládá se předmět, text, odkaz, kanály a příjemci podle rolí (včetně vyloučení). Vybraný turnaj se uloží jako zástupné `{turnaj}` (název) a `{turnaj_id}` (v odkazu), takže stejnou šablonu použiješ pro další turnaj: stačí vybrat turnaj a šablonu načíst. Šablony vidí a mohou upravovat všichni, kdo smějí posílat zprávy.

## Automatické odpovědi na dotazy v turnaji

U stolu je v panelu rozbalovátko **Automatické odpovědi** (vedle „Ukazování karet“). Pro **Rebuy**, **Nový vstup** a **Add-on** si zvolíš: *Zeptat se* (výchozí, nic se nemění), *Nikdy* nebo *Vždy*.

- Dialog se ukáže dál, s odpočtem „Automatická odpověď … za N s“. Kdykoli ho můžeš přebít kliknutím.
- Po odpočtu odpoví **server** za tebe, i když jsi odpojený. Zapíše se do protokolu jako `turnaj.auto_odpoved`.
- *Vždy* provede placenou akci (rebuy, nový vstup, add-on). Limity turnaje a zůstatek peněženky platí dál; když akce nejde (nedostatek peněz, vyčerpaný počet rebuy), dotaz zůstane k ruční odpovědi.
- *Nikdy* nabídku odmítne. U rebuy hráč vypadne hned a hra na vypršení času nečeká.
- Má-li hráč na výběr rebuy i nový vstup, provede se první, který má *Vždy*. *Nikdy* platí, jen když je tak nastavené vše, co se nabízí.
- Odpočet nastavuje správce: **Odpočet automatické odpovědi (zdarma)** (výchozí 3 s) a **(placené akce)** (výchozí 5 s, nejméně 3 s). Odpověď přijde nejpozději vteřinu před koncem času na rozhodnutí.
- Hlasování o run it twice a ukazování karet mají své předvolby už dřív (řádky *Run it* a *Ukazování karet*).
- Neplatí pro živé turnaje, kde zapisuje ředitel.

## Zrušení turnaje vrací všechno

Zrušený turnaj se vrátí celý: každému se vrátí všechny jeho platby (vstup, rebuy, add-on, poplatek) a **vyplacená bounty za vyřazení se vezme zpět** od těch, kdo ji dostali. Každý hráč je pak přesně tam, kde byl před turnajem.

- Peněženka nejde do mínusu. Pokud držitel bounty mezitím peníze utratil, vezme se jen to, co na peněžence je. Zbytek bounty se vrátí poměrně podle toho, kolik kdo do bounty vložil.
- **Plánovaná přestávka** je ve widgetu **Hodiny turnaje** zvýrazněná rámečkem, stručně ve tvaru „☕ Pauza za 12:34 (10 min)“: za jak dlouho začne a jak dlouho potrvá (u levelů podle hand: „☕ Pauza za 27 hand (10 min)“). Když přestávka začne po právě hraném levelu, je rámeček vyplněný. Čas nepočítá s pauzami turnaje.
- **Rebuy má přednost před add-onem:** kdo na konci levelu právě rozhoduje o rebuy, add-on dostane až po rozhodnutí a s vlastním plným časem; kdo rebuy odmítne a vypadne, add-on nedostane.
- **Dopad výhry:** u vítěze se stack plynule přičte, u středního potu (od `table.winImpactMediumBb`, výchozí 20 BB) se od jeho karet rozběhne jemná vlna, u velkého (od `table.winImpactBigBb`, 100 BB) dvě vlny a krátké prosvícení stolu. Každý hráč si to nastaví v osobním nastavení (**Animace dopadu výhry**: vypnuto / jemně / plně); při „méně pohybu“ v systému se vlny nepouštějí.
- **Chipleader:** v turnaji (od tří hráčů ve hře, jen když je jeden hráč s nejvíc žetony ze všech stolů) má hráč u jména 👑; když se jím stane někdo jiný, koruna u něj spadne a zhoupne se. Vypnout jde v osobním nastavení (**Koruna chipleadera**). V živém turnaji se nezobrazuje, žetony tam server nezná.
- **Nejlepší bounty hunter:** v turnaji s bounty má hráč ve hře, který zatím získal na bounty nejvíc, u jména malý podběrák. Při shodě, nebo dokud nikdo nic nezískal, ho nemá nikdo. Vypnout jde v osobním nastavení (**Podběrák nejlepšího bounty huntera**).
- **Okno s informacemi o hráči** se otevře najetím myší na jeho jméno (na telefonu klepnutím na jméno), ne z karet ani ze žetonů, a po 5 sekundách se samo zavře. Dobu změníš v osobním nastavení (**Okno s informacemi o hráči: zavřít po**, 0 = nezavírat).
- **Vítězná kombinace:** po showdownu se pět karet vítězné kombinace (na stole i v rukách) vysune nahoru, třikrát zahýbe a zazáří; ostatní karty se ztlumí. U run it twice a handy bez showdownu se nic nezvýrazňuje. Při zapnuté volbě „méně pohybu“ v systému se karty jen vysunou.
- **Ukázání karet i po showdownu** (`special.showCardsFolded`, výchozí vypnuto, závisí na Ukázání karet): složený hráč smí po skončené handě ukázat karty, i když se hand dohrála do showdownu. Hráči, kteří ve showdownu byli, nic dobrovolně ukazovat nemusí. Čas na ukázání (`time.showCardsMs`) se po showdownu přidá, jen když je ve hře složený hráč s kartami.
- **Poslední akce** v turnaji ukazuje stručně i turnajové události: 🔁 rebuy, ➕ add-on, ↩ nový vstup, 💥 vyřazení (s bounty), vypadnutí a počet zbývajících, ⏫ nový level, 🫧 bublinu, 🏆 konec turnaje a 🎯 uplatněnou odměnu na hlavu (komu, kolik a kdo ji dostal).
- **Souhrn po vypadnutí:** kdo vypadne z běžícího turnaje, dostane okno se souhrnem (kolik vložil: buy-in, rebuy, add-on, na kterém místě skončil, výhra za umístění a bounty). Znovu ho vyvoláš tlačítkem **Můj souhrn** nad stolem, i když ostatní ještě hrají. Výhra za umístění se vyplatí až po konci turnaje.
- **Odměna na hlavu:** když se tvoje vypsaná odměna uplatní, ukáže se ti nahoře výrazný pruh (kdo byl vyřazen a kdo odměnu dostal) a přijde upozornění do zvonečku. V tabulce výsledků (okno po konci turnaje i stránka turnaje) je sloupec **Odměny na hlavu**: zeleně získané za vyřazení, červeně ztracené (odměna, kterou jsi vypsal a dostal ji někdo jiný); započítává se i do zisku, a je i v CSV.
- **Odměna na hlavu, kdy se vyplatí:** v turnaji s rebuy nebo novým vstupem si při vypisování zvolíš podmínku: **až při definitivním vyřazení z turnaje** (odměnu dostane ten, kdo hráče vyřadí nadobro), nebo **při každém vypadnutí** (dostane ji už ten, kdo hráče připraví o všechny žetony, i když si poražený koupí rebuy a hraje dál). V seznamu má taková odměna poznámku „při vypadnutí“. Co je předvolené, určuje Správa → Nastavení → Speciální prvky (`headBounty.defaultCondition`). V turnaji bez rebuy se volba nenabízí, tam je vypadnutí totéž co vyřazení. U živého turnaje (bez karet v aplikaci) se odměna vyplácí při zapsaném vyřazení.
- **Rebuy těsně po prohře:** kdo právě prohrál všechny žetony, koupí rebuy až po zpracování vypadnutí (nabídne se mu okno Rebuy). Ten, kdo ho porazil, tak bounty dostane vždy.
- Sázky na turnaj a odměny na hlavu se při zrušení vrací jako dřív.
- **Statistiky:** zrušený turnaj nezanechá žádné statistiky. Smažou se jeho handy a záznamy o vyřazení a XP všech hráčů se přepočítá z toho, co zbylo. Už získané úspěchy (achievementy) a jejich XP zůstávají. Skill se u zrušeného turnaje nikdy nepočítal.
- Vrácení najdeš v účetní knize jako „Vrácení platby za turnaj“ (a „zrušení turnaje: vrácení vyplacené bounty“).

## Ovládání oken s volbou a odmítnutí rebuy

- V každém okně s malou volbou (buy-in, rebuy, add-on, hlasování o run it twice, ukázání karet…) jde výběr přepínat **kurzorovými šipkami** (vlevo/nahoru a vpravo/dolů) i klávesou **Tab**. První šipka zaměří hlavní tlačítko. Enter nebo mezerník ho potvrdí, Esc okno zavře. Výjimkou jsou okna **rebuy** a **add-onu**: ta zůstanou na obrazovce, dokud nezvolíš některé tlačítko (klepnutí vedle ani Esc je nezavřou), aby se nabídka nedala zavřít omylem.
- Okno o **rebuy** má tlačítko **Odmítnout**. Použiješ ho, když sis během odpočtu automatické odpovědi rozmyslel a rebuy už nechceš: vypadneš hned a automatika už nic nekoupí. Okno **add-onu** má tlačítko **Ne** a funguje stejně.
- **Výška sázky z klávesnice:** šipky ↑/↓ mění sázku po **malém blindu** (stejně kolečko myši), šipky ←/→ ji ladí **jemně po jedné jednotce**. Funguje i s fokusem na posuvníku.
- **Žádost o dobití v peněžence** je ve výchozím stavu vypnutá (`economy.topupRequestsEnabled`, Správa → Nastavení → Ekonomika). Chybějící Korony řeší předschválený úvěr nebo přímo správce v Pokladně; kdo žádosti používat chce, zapne je přepínačem.
- **Co se počítá do výsledků:** statistiky, žebříčky, přehledy hráčů, graf výdělku, roční statistika, výsledky turnajů i večery vždy zahrnují **všechno, co se u hry stalo**: výhry, bounty, odměny na hlavu a sázky bokem. Počítají se k turnaji, ke kterému patří, a platí to i pro diváky, kteří jen vsadili. Ve výsledku turnaje je sloupec *Sázky bokem* a v osobní statistice řádek *z toho sázky a odměny na hlavu*.
- **Storno odměny na hlavu (správce):** u odměny na stránce sázek turnaje je tlačítko **Stornovat** (oprávnění *Stornovat pohyby*, které přidělíš roli v Lidé → Role; povinný důvod). Částka se odebere tomu, kdo ji dostal, a vrátí zadavateli (propadlou vrátí dům, čekající se uvolní z úschovy). V účetní knize zůstane pohyb *Odměna na hlavu (storno)*, takže nic nezmizí, a ve statistikách, výsledcích turnaje i večerech se odměna přestane započítávat. Příjemce musí mít částku na peněžence, jinak storno nejde (nejdřív ho dobij).
- **Účet herny (Finance):** tabulka za měsíc a za rok je návaznost zůstatku: *zůstatek na začátku + příjmy (podle druhu pohybu) − ostatní odchody (vrácené poplatky, doplatky garancí, storna) − zapsané výdaje = zůstatek na konci*. Konec se vždy rovná aktuálnímu zůstatku domu; kdyby ne, ukáže se upozornění.
- **Stránka večera:** tabulka *Pořadí a výsledek v penězích* řadí hráče podle výsledku v penězích, ukazuje buy-in, rebuy, add-on, výhry, bounty, odměny na hlavu a sázky a výsledek vpravo zvýrazněný. Body a XP v ní nejsou. Starší večery ukážou tyto sloupce po stisknutí *Přepočítat souhrn*.
- **Profit a pořadí sloupců:** ve všech tabulkách (večer, výsledek turnaje, vyúčtování v peněžence, živý cash) i v CSV exportech je sloupec peněžního výsledku **Profit** a složky jdou vždy stejně: cash vklady a výběry, buy-in, rebuy, add-on, výhra, bounty, odměny na hlavu, sázky, vrácení.
- **Stůl vyplní okno:** u stolu v ⚙️ Nastavení → *Velikost a rozložení* (nebo v Osobním nastavení → *Stůl vyplní okno*) jde zapnout přizpůsobení stolu oknu: stůl se zvětší na zbývající výšku okna a při změně velikosti okna aplikace se sám přepočítá. Posuvník *Stůl: velikost* ho dál zmenšuje. Ve výchozím stavu je vypnuto.
- **Stránka večera:** shora pořadí a výsledek v penězích, ocenění (MVP = hráč s nejvíc body, číslo v závorce jsou jeho body z peněz, umístění, vyřazení a XP podle vah v nastavení večerů), statistiky večera, hry večera (u každé tlačítko *Otevřít výsledek*) a na konci sbalitelný *Rozpis všech pohybů*.

- **Ocenění večera:** *Smolař* ukáže handu graficky (společné karty, jeho karty, čemu čelil, a karty, které ho porazily, s názvy kombinací). *Handa večera* je nejsilnější kombinace, která na showdownu padla (jen z ukázaných karet), pětice karet zvýrazněná. Hlasování o handě večera už není. Pod oceněními je sbalitelná *Legenda* (MVP, Lovec, Bankér, Smolař, Handa večera).
- **Výsledek turnaje:** místo Hodin jsou v *Informacích* řádky *Ukončen*, *Ukončen v kole* a *Celkový čas*. Widget *Výplaty* říká, kolik z prize poolu dostane který hráč podle umístění: před koncem je to náhled, po skončení skutečně vyplacené částky se jmény hráčů (bounty a odměny na hlavu jsou ve výsledkové tabulce).
- **Profil a osobní nastavení:** v profilu je za e-mailem tvoje role a tlačítko *Odhlásit*. *Osobní limity* jsou sbalené (správce v nastavení limitů určuje, které položky hráč vidí) a kartu *Poznámky o hráčích* jde v osobním nastavení vypnout (*Poznámky o hráčích v profilu*). V osobním nastavení jdou karty za sebou: Vzhled a ovládání, E-mail, Chat, Hlasatel, Zvukové emotikony; pod nimi Správa nastavení, knihovna zvukových emotikonů a nakonec Diagnostika.

## Jak ověřit, že data sedí (kontrola konzistence)

Správce a pokladník s přístupem ke knize najdou ve **Správa → Pokladna** sbalitelnou kartu **Kontrola konzistence dat**. Tlačítko **Spustit kontrolu** projde účetní knihu a statistiky a nic nemění. Co se kontroluje:

1. každý pohyb v knize má nulový součet a aspoň dva záznamy,
2. součet všech účtů je nula,
3. zůstatky v paměti serveru odpovídají databázi a součtu pohybů,
4. žádný účet kromě vydání měny není v mínusu,
5. skončené a zrušené hry nemají nic v poolu, bounty ani úschově (odměny na hlavu a sázky),
6. dluhy z kontokorentu odpovídají čerpání a splátkám v knize,
7. výsledky turnajů ve statistikách odpovídají knize,
8. každý skončený turnaj má výsledky ve statistikách.

Zelené ✔ znamená v pořádku. U červeného ✖ se ukážou příklady. Chybějící výsledky skončeného turnaje (např. po pádu serveru nebo údržbě) doplní tlačítko **Doplnit chybějící výsledky** (peníze se tím nemění, XP a skill pak přepočítá *Správa → Údržba*). Kontrolu doporučujeme pustit po větších zásazích do peněz, po obnově ze zálohy a po údržbě.

### Proč se čísla mohou lišit mezi obrazovkami
- **Přehled hráčů, vyúčtování v peněžence, večery a roční statistika** počítají peníze z účetní knihy a vždy zahrnují všechno, co se u hry stalo (výhry, bounty, odměny na hlavu a sázky bokem). Cash zahrnuje i žetony, které má hráč ještě u stolu.
- **Rozpracovaný turnaj** (registrace nebo běží) se v těchto přehledech počítá jako zaplacený vstup, dokud neskončí. Po skončení se přičte výplata.
- **Žebříček** má vlastní pravidla (nejmenší počet hand pro cash, sezóny) a čerpá z uložených výsledků turnajů, proto se jeho pořadí může od Přehledu lišit.
- **Kontokorent** se do výdělku nepočítá: výhra ve hře zůstává celá, splátka je samostatný pohyb.


## Divize skillu a kde je vidět

Skill hráče se překládá na divizi s ikonou: 🥔 Brambora, 🐟 Kapr, 🦊 Liška, 🐺 Vlk samotář a 🐉 Drak od zeleného stolu. Hranice, názvy, ikony i barvy změníš v Nastavení → Skill → Divize (tvar `Název|ikona|barva|od`, oddělené středníkem; první divize musí začínat na 0). Divizi najdeš v Lobby v kartě Moje konto (i s počtem bodů do další divize), v žebříčku hráčů v Lobby a na stránce Postup. Stránka Postup funguje i s vypnutým XP, stačí zapnutý skill. Když správce skryje čísla skillu, zůstane vidět jen divize a ikona.

Sadu divizí přepneš v Nastavení → Skill → Sada divizí: Zvířátka (výchozí), Vojenské hodnosti (🔰 Vojín, 🛡️ Desátník, 🎖️ Poručík, ⭐ Major, 🌟 Generál) nebo Vlastní (použije se text z nastavení Divize). Přepnutí mění jen názvy a ikony, skill hráčů zůstává. Ikona divize je také ve veřejných žebříčcích a v televizním zobrazení.

- **Barva hráče:** každý hráč má svou barvu, která se ukazuje jako tečka u jména v žebříčcích a přehledech (lobby, Statistiky, skill, veřejný přehled, televize) a jako barva čáry v grafech srovnání. Správce ji nastaví v **Správa → Uživatelé → sloupec Barva**: paleta má 12 odstínů (sloupce) a 5 tónů od světlého po tmavý (řádky); volba "Automaticky" přidělí volnou barvu podle pořadí registrace. Základní odstíny jde změnit v editoru vzhledu (Barva hráče 1 až 12).

### Prokliky v nastavení

U každého nastavení otevřeš nápovědu klepnutím na **?**. Když nastavení souvisí s jiným nastavením nebo se pohodlněji nastavuje jinde, je pod nápovědou řádek **Souvisí**: šipka **→** tě přenese na jiné nastavení v tomtéž formuláři (karta se sama rozbalí a řádek se zvýrazní), šipka **↗** vede na jinou stránku (Osobní nastavení nebo stránku Správy).

### Stůl na telefonu

Na telefonu jsou sázky, právě provedené akce, šance na výhru a bounty v jednom úsporném řádku přímo pod žetony každého hráče. Střed stolu tak zůstává volný a karty na stole i bank jsou vždy vidět, i když hraje devět hráčů. Bank se ukazuje jen číslem. Kdo chce původní podobu (sázky na stole, bubliny s akcemi), vypne v osobním nastavení **Telefon: sázky a akce u sedadel**. Na počítači se nic nemění.

### Osobní nastavení

Stránka **Nastavení** začíná přehledem: nahoře hledání, pod ním karta **Rychlé** s nejčastějšími přepínači a šest témat: **U stolu**, **Zvuky a vibrace**, **Upozornění**, **Vzhled**, **Telefon** (na počítači **Počítač**) a **Pokročilé**. Klepnutím na téma se otevřou jen jeho volby, tlačítkem **Zpět na přehled** se vrátíš. Nastavení pro druhé zařízení, sdílení a obnovu nastavení a diagnostiku najdeš v Pokročilém.

U každého tématu je v přehledu vidět současný stav (například „Zvuky hry zapnuté · hlasitost 60 %“). V tématu se nejdřív ukážou jen nejpoužívanější volby (**Základní**); tlačítkem **Vše** nebo **Ukázat i dalších … nastavení** se rozbalí všechny a aplikace si volbu pamatuje. Delší části mají vlastní obrazovku, na kterou vede řádek nahoře v tématu: **Motiv** (ve Vzhledu), **Pořadí widgetů** (v Telefonu), **Zvukové emotikony** (ve Zvucích), **Správa nastavení** a **Diagnostika účtu** (v Pokročilém).

### Nastavení u stolu

Ozubené kolo **⚙️** v liště stolu (na počítači i na telefonu, vždy jen jedno) otevře okno **Nastavení u stolu**. Jsou v něm nejčastější přepínače (zakrytí karet, klávesové zkratky nebo vibrace…), **Plánované tahy**, **Ukazování karet** a automatické odpovědi v turnaji, na telefonu oddíl **Zvuk** se všemi přepínači zvuku (na počítači je zvuk v liště pod 🔊) a oddíl **Velikost a rozložení**: na počítači velikost a umístění plochy hry, velikost stolu, měřítko okna, rozložení panelů a zapnutí mobilního rozložení; na telefonu velikost prvků, výška stolu, pořadí widgetů a vypnutí mobilního rozložení. Okno leží u dolního okraje, takže stůl zůstává vidět. Odkaz **Všechna nastavení** vede do Osobního nastavení.

Ikony mají u stolu vždy jeden význam: 🔊 jsou přepínače zvuku, 🎺 zvukové emotikony, ⚙️ nastavení u stolu, 🧩 rozložení panelů, ⛶ celá obrazovka, ↗ chat ve velkém okně a 🔗 sdílení stolu v chatu.

### Označení karet k ukázání, dokup a předvolby ve widgetu O hře

- **Ukázat kartu předem:** během handy klepni na svou kartu (nebo postupně na obě). Karta se povysune a dostane rámeček a u sedadla se objeví štítek „👁 Ukážu 1 kartu“ nebo „Ukážu obě karty“. Jakmile handa skončí bez showdownu (všichni ostatní složili), označená karta se sama ukáže ostatním. Dalším klepnutím označení zrušíš; s novou handou se maže. Dokud se karta neukáže, nikdo jiný o označení neví. Kdo má zapnuté *Zakrýt moje karty* a hraje na telefonu, tomu klepnutí dál jen přepíná nahlédnutí do karet.
- **Dokup u cash stolu** provází krátká animace u sedadla hráče: žetony a štítek „+částka · DOKUP“. Vidí ji všichni u stolu. Vypíná se společně s ostatními animacemi událostí (osobní nastavení).
- **⚙️ ve widgetu O hře** (na počítači, v záhlaví widgetu) rozbalí předvolby: plánované tahy, v turnaji automatické odpovědi na rebuy a add-on a ukazování karet po handě. Stejné volby jsou dál v ⚙️ Nastavení u stolu; na telefonu jen tam.
- **Hledání v tématu nastavení:** po otevření tématu v osobním nastavení (například **U stolu**) je nahoře pole *Hledat v tématu…*. Stačí napsat část názvu a ukážou se jen odpovídající volby.
- **Hlasitost fanfáry koruny a podběráku** je ve výchozím stavu o pětinu nižší než dřív. Mění se v osobním nastavení volbou *Hlasitost zvuku změny statusu*: 100 % znamená stejně hlasitě jako ostatní zvuky hry, vyšší číslo hlasitěji.
