/**
 * Morning meeting quizzes (the Owner, 21 Dec 2026): run live through Quiz time
 * exactly like the Academy quizzes, but for the whole office. Started from the
 * Quiz time picker ("Morning meeting") or a run-through line `QUIZ: <id>`.
 * They're session "day 3" on the server: nothing is saved into workbooks.
 *
 * Same shape as the Academy quizzes: p = question, o = four answers,
 * a = the right one (0-3), w = a line shown once the answer is revealed.
 */
import type { Quiz } from './day1';

export const MEETING_DAY = 3;

export const MEETING_QUIZZES: Quiz[] = [
  {
    id: 'xmas26', title: 'The Loris Christmas Quiz', qs: [
      // Round 1: General knowledge
      { p: 'General knowledge · Which planet is known as the Red Planet?', o: ['Venus', 'Mars', 'Jupiter', 'Saturn'], a: 1, w: 'Mars.' },
      { p: 'General knowledge · What’s the tallest mountain in the UK?', o: ['Snowdon', 'Scafell Pike', 'Ben Nevis', 'Ben Macdui'], a: 2, w: 'Ben Nevis, in the Scottish Highlands.' },
      { p: 'General knowledge · How many days are there in a leap year?', o: ['364', '365', '366', '367'], a: 2, w: '366: the extra day is 29 February.' },
      { p: 'General knowledge · Which Italian city are AC Milan and Inter from?', o: ['Rome', 'Turin', 'Naples', 'Milan'], a: 3, w: 'Milan. They share the San Siro.' },
      { p: 'General knowledge · How many players does a football team have on the pitch?', o: ['9', '10', '11', '12'], a: 2, w: '11, goalkeeper included.' },
      { p: 'General knowledge · What’s the capital of Australia?', o: ['Sydney', 'Melbourne', 'Canberra', 'Perth'], a: 2, w: 'Canberra, not Sydney.' },
      { p: 'General knowledge · How many sides does a hexagon have?', o: ['5', '6', '7', '8'], a: 1, w: 'Six.' },
      { p: 'General knowledge · What’s the largest ocean in the world?', o: ['Atlantic', 'Indian', 'Arctic', 'Pacific'], a: 3, w: 'The Pacific.' },
      { p: 'General knowledge · What’s the chemical symbol for gold?', o: ['Go', 'Gd', 'Au', 'Ag'], a: 2, w: 'Au. (Ag is silver.)' },
      { p: 'General knowledge · Which country gave the Statue of Liberty to the USA?', o: ['France', 'England', 'Spain', 'Italy'], a: 0, w: 'France.' },
      // Round 2: The Modern Milkman
      { p: 'The Modern Milkman · What year did Modern Milkman start?', o: ['2014', '2016', '2018', '2020'], a: 2, w: '2018.' },
      { p: 'The Modern Milkman · About how many times does a glass bottle get reused?', o: ['About 5', 'About 10', 'About 20', 'About 50'], a: 2, w: 'About 20 times.' },
      { p: 'The Modern Milkman · Roughly how many products do they sell?', o: ['About 50', 'About 100', 'About 200', 'About 500'], a: 2, w: '214 products.' },
      { p: 'The Modern Milkman · Until what time can a customer change tomorrow’s order?', o: ['12pm', '5pm', '8pm', '11pm'], a: 2, w: '8pm the day before.' },
      { p: 'The Modern Milkman · What makes a sign-up Gold?', o: ['£5+ a week', '£8+ a week', '£10+ a week', '£15+ a week'], a: 2, w: 'A repeat weekly order of £10 or more.' },
      { p: 'The Modern Milkman · Which of these is one of their four values?', o: ['Brave', 'Cheap', 'Fast', 'Quiet'], a: 0, w: 'Brave, together, real and curious.' },
      { p: 'The Modern Milkman · Roughly how many hubs do they have?', o: ['About 5', 'About 15', 'About 50', 'About 100'], a: 1, w: 'About 15, from Newcastle to Southampton.' },
      { p: 'The Modern Milkman · Roughly how many deliveries do they do a night?', o: ['About 3,000', 'About 10,000', 'About 30,000', 'About 100,000'], a: 2, w: 'About 30,000 a night.' },
      { p: 'The Modern Milkman · From what time do deliveries start arriving?', o: ['From 6pm', 'From 9pm', 'From 11pm', 'From 5am'], a: 2, w: 'From 11pm.' },
      { p: 'The Modern Milkman · Modern Milkman is a certified B…?', o: ['B Team', 'B Corp', 'B Grade', 'B Line'], a: 1, w: 'B Corp.' },
      // Round 3: Music
      { p: 'Music · Which band released “Last Christmas”?', o: ['Wham!', 'Take That', 'Slade', 'Wizzard'], a: 0, w: 'Wham!' },
      { p: 'Music · Who sings “All I Want for Christmas Is You”?', o: ['Whitney Houston', 'Mariah Carey', 'Ariana Grande', 'Leona Lewis'], a: 1, w: 'Mariah Carey.' },
      { p: 'Music · Which band released “Fairytale of New York”?', o: ['The Pogues', 'Oasis', 'U2', 'The Darkness'], a: 0, w: 'The Pogues, with Kirsty MacColl.' },
      { p: 'Music · Which Leeds band had a hit with “I Predict a Riot”?', o: ['Arctic Monkeys', 'Kaiser Chiefs', 'The Kooks', 'Kasabian'], a: 1, w: 'Kaiser Chiefs, from Leeds.' },
      { p: 'Music · Who did the Eras Tour?', o: ['Beyoncé', 'Adele', 'Taylor Swift', 'Dua Lipa'], a: 2, w: 'Taylor Swift.' },
      { p: 'Music · Ed Sheeran grew up in which county?', o: ['Yorkshire', 'Suffolk', 'Kent', 'Cornwall'], a: 1, w: 'Suffolk.' },
      { p: 'Music · Which band was Harry Styles in?', o: ['The Wanted', 'JLS', 'One Direction', 'Busted'], a: 2, w: 'One Direction.' },
      { p: 'Music · Who released “Bad Guy” in 2019?', o: ['Billie Eilish', 'Olivia Rodrigo', 'Lizzo', 'Halsey'], a: 0, w: 'Billie Eilish.' },
      { p: 'Music · Which band did Liam and Noel Gallagher form?', o: ['Blur', 'Oasis', 'The Verve', 'Pulp'], a: 1, w: 'Oasis.' },
      { p: 'Music · Which Croydon rapper headlined Glastonbury in 2019?', o: ['Dave', 'Skepta', 'Stormzy', 'Central Cee'], a: 2, w: 'Stormzy.' },
      // Round 4: The Loris Group
      { p: 'The Loris Group · What was the office’s total last week?', o: ['45', '51', '55', '60'], a: 2, w: '55, our best week of the run.' },
      { p: 'The Loris Group · And four weeks ago?', o: ['35', '42', '45', '49'], a: 0, w: '35. Then 51, then 55.' },
      { p: 'The Loris Group · Who did 20 last week?', o: ['Lauren', 'Val', 'Karina', 'Louis'], a: 0, w: 'Lauren: 20 at a 4.0 average.' },
      { p: 'The Loris Group · What’s 200 LW?', o: ['200 days in by Easter', '200 a week by the end of February', '200 Golds in a month', '200 doors a day'], a: 1, w: '200 sign-ups a week by the end of February.' },
      { p: 'The Loris Group · What do we get when we hit 75 in a week?', o: ['Go-karting', 'An office party', 'Taco Tuesday', 'A trip away'], a: 2, w: 'Taco Tuesday. Then go-karting at 100.' },
      { p: 'The Loris Group · What’s the team motto?', o: ['Never give up', 'Tomorrow is a new day', 'One more door', 'Work hard, play hard'], a: 1, w: 'Tomorrow is a new day.' },
      { p: 'The Loris Group · How many people should you speak to in a day?', o: ['25', '50', '70', '120'], a: 2, w: '120 doors, 70 spoken to, 25 pitched, 15 closed, 4+ sign-ups.' },
      { p: 'The Loris Group · What’s Louis’s best ever week?', o: ['149', '199', '249', '299'], a: 2, w: '249 sign-ups in a week.' },
      { p: 'The Loris Group · What’s the full client acquisition fee (full CAF) for a Gold with The Round?', o: ['£28', '£35', '£49', '£60'], a: 2, w: '£49: £28 to the BA and £21 to the office.' },
      { p: 'The Loris Group · How are we being paid over Christmas?', o: ['Normal rate', 'Full CAF from your 5th sale of the day', 'Full CAF from your 4th sale of the day', 'Full CAF from your 3rd sale of the day'], a: 3, w: 'Full CAF, £49 instead of £28, on your 3rd sale of the day and every one after it.' },
    ],
  },
  {
    id: 'xmas26b', title: 'The Loris Christmas Quiz 2', qs: [
      { p: 'Food · Which spice comes from a crocus flower?', o: ['Turmeric', 'Saffron', 'Paprika', 'Cumin'], a: 1, w: "Saffron: the threads are the flower's stigmas, picked by hand." },
      { p: 'Food · What pastry are profiteroles made from?', o: ['Puff', 'Choux', 'Filo', 'Shortcrust'], a: 1, w: 'Choux pastry.' },
      { p: 'Food · Which country does halloumi come from?', o: ['Cyprus', 'Greece', 'Turkey', 'Lebanon'], a: 0, w: 'Cyprus.' },
      { p: 'Food · Which nut is marzipan made from?', o: ['Hazelnuts', 'Cashews', 'Pistachios', 'Almonds'], a: 3, w: 'Almonds.' },
      { p: 'Food · What’s the Japanese name for sliced raw fish served without rice?', o: ['Sushi', 'Sashimi', 'Tempura', 'Nigiri'], a: 1, w: 'Sashimi. Sushi is the rice.' },
      { p: 'Food · Which Italian cheese goes in a tiramisu?', o: ['Mascarpone', 'Ricotta', 'Mozzarella', 'Gorgonzola'], a: 0, w: 'Mascarpone.' },
      { p: 'Food · What’s the main ingredient in baba ganoush?', o: ['Chickpeas', 'Courgette', 'Aubergine', 'Lentils'], a: 2, w: 'Aubergine.' },
      { p: 'Food · Which vegetable gives borscht its colour?', o: ['Beetroot', 'Red cabbage', 'Carrot', 'Red pepper'], a: 0, w: 'Beetroot.' },
      { p: 'Food · What is a Scotch bonnet?', o: ['A pastry', 'A chilli pepper', 'A cheese', 'A sausage'], a: 1, w: 'A very hot chilli pepper.' },
      { p: 'Food · Goulash is the national dish of which country?', o: ['Poland', 'Austria', 'Hungary', 'Czechia'], a: 2, w: 'Hungary.' },
      { p: 'Film · What’s the hotel called in The Shining?', o: ['The Overlook', 'The Grand', 'The Stanley', 'The Bates'], a: 0, w: 'The Overlook. (The Stanley is the real hotel that inspired it.)' },
      { p: 'Film · Who has won the most Best Actor Oscars?', o: ['Tom Hanks', 'Jack Nicholson', 'Daniel Day-Lewis', 'Denzel Washington'], a: 2, w: 'Daniel Day-Lewis, with three.' },
      { p: 'Film · In Home Alone, where is the family flying to?', o: ['New York', 'Paris', 'London', 'Florida'], a: 1, w: 'Paris. New York is Home Alone 2.' },
      { p: 'Film · Which was the first non-English-language film to win Best Picture?', o: ['Roma', 'Amélie', 'Life Is Beautiful', 'Parasite'], a: 3, w: 'Parasite, in 2020.' },
      { p: 'Film · Who directed Jaws?', o: ['Steven Spielberg', 'George Lucas', 'Ridley Scott', 'James Cameron'], a: 0, w: 'Steven Spielberg.' },
      { p: 'Film · In The Matrix, which pill does Neo take?', o: ['The red pill', 'The blue pill', 'The green pill', 'The white pill'], a: 0, w: 'The red pill.' },
      { p: 'Film · Which film has the line “Life is like a box of chocolates”?', o: ['Big', 'Cast Away', 'Forrest Gump', 'The Green Mile'], a: 2, w: 'Forrest Gump.' },
      { p: 'Film · Who played the Joker in The Dark Knight?', o: ['Jared Leto', 'Joaquin Phoenix', 'Heath Ledger', 'Jack Nicholson'], a: 2, w: 'Heath Ledger.' },
      { p: 'Film · Which was the first film to take $1 billion at the box office?', o: ['Jurassic Park', 'Star Wars', 'Avatar', 'Titanic'], a: 3, w: 'Titanic.' },
      { p: 'Film · What’s the fictional African country in Black Panther?', o: ['Zamunda', 'Wakanda', 'Genovia', 'Latveria'], a: 1, w: 'Wakanda. (Zamunda is Coming to America.)' },
      { p: 'General knowledge · Which element has the symbol K?', o: ['Krypton', 'Potassium', 'Calcium', 'Phosphorus'], a: 1, w: 'Potassium.' },
      { p: 'General knowledge · What year did the Berlin Wall fall?', o: ['1989', '1985', '1991', '1993'], a: 0, w: '1989.' },
      { p: 'General knowledge · What’s the smallest country in the world?', o: ['Vatican City', 'Monaco', 'San Marino', 'Liechtenstein'], a: 0, w: 'Vatican City.' },
      { p: 'General knowledge · How many bones are in the adult human body?', o: ['186', '226', '206', '256'], a: 2, w: '206.' },
      { p: 'General knowledge · What’s the capital of Canada?', o: ['Toronto', 'Vancouver', 'Ottawa', 'Montreal'], a: 2, w: 'Ottawa.' },
      { p: 'General knowledge · Which planet has the most moons?', o: ['Jupiter', 'Uranus', 'Saturn', 'Neptune'], a: 2, w: 'Saturn.' },
      { p: 'General knowledge · How many hearts does an octopus have?', o: ['1', '3', '2', '8'], a: 1, w: 'Three.' },
      { p: 'General knowledge · What’s the longest river in the UK?', o: ['The Thames', 'The Trent', 'The Tyne', 'The Severn'], a: 3, w: 'The Severn.' },
      { p: 'General knowledge · Which country has the most time zones?', o: ['Russia', 'USA', 'France', 'China'], a: 2, w: 'France, thanks to its overseas territories.' },
      { p: 'General knowledge · What year did the Titanic sink?', o: ['1905', '1912', '1918', '1923'], a: 1, w: '1912.' },
    ],
  },
];
