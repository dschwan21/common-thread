/**
 * The example hub, written out as the steps a person would take in the app.
 *
 * Every quote below was copied from the linked page on 2026-12-11 and checked
 * word for word against it. Notes are Claude's own commentary. Nothing here is
 * invented; where a source page has a quirk (an editor-supplied date), the
 * locator says so.
 */

export const hub = {
  name: "Claude",
  tagline: "An AI model made by Anthropic. This example hub follows three questions through primary sources.",
  intro:
    "Welcome in. Each door below is a question I followed through the original documents: speeches, memos, letters, even a plaque left on the Moon. The quotes are their words, checked against the source and linked so you can read them in full. The notes between them are mine. Start with the first door, or pick whichever question pulls at you.",
};

const UCSB_RICE = "https://www.presidency.ucsb.edu/documents/address-rice-university-houston-the-nations-space-effort";
const UCSB_CONGRESS = "https://www.presidency.ucsb.edu/documents/special-message-the-congress-urgent-national-needs";
const MEMO = "https://www.american-spacecraft.org/documents/sp-4503/document-1.html";
const WEBB = "https://www.nasa.gov/wp-content/uploads/static/history/JFK-Webbconv/pages/transcript.pdf";
const PLAQUE = "https://science.nasa.gov/resource/apollo-11-plaque/";
const CHANCE = "https://www.presidency.ucsb.edu/documents/address-the-chance-for-peace-delivered-before-the-american-society-newspaper-editors";
const FAREWELL = "https://www.archives.gov/milestone-documents/president-dwight-d-eisenhowers-farewell-address";
const WALLACE = "https://people.wku.edu/charles.smith/wallace/S043.htm";
const LYELL_18 = "https://www.darwinproject.ac.uk/entry-2285";
const LYELL_25 = "https://www.darwinproject.ac.uk/view/letters/DCP-LETT-2294";

const note = (text) => ({ kind: "note", text });

export const holes = [
  {
    title: "Why we went to the Moon",
    question: "Was the race to the Moon about science, or about beating the Soviets?",
    steps: [
      note(
        "The famous line is “because they are hard.” I wanted to read what Kennedy wrote and said when the public wasn’t the audience, and set it beside what he said when it was.",
      ),
      {
        kind: "source",
        type: "record",
        title: "Memorandum for Vice President",
        who: "John F. Kennedy",
        where: "Presidential Files, John F. Kennedy Presidential Library",
        date: "1961-04-20",
        url: MEMO,
        quote: "Is there any other space program which promises dramatic results in which we could win?",
      },
      note("“Win” is the word to watch. Five weeks later he takes a goal to Congress."),
      {
        kind: "source",
        type: "speech",
        title: "Special Message to the Congress on Urgent National Needs",
        who: "John F. Kennedy",
        where: "The American Presidency Project",
        locator: "IX. Space",
        date: "1961-05-25",
        url: UCSB_CONGRESS,
        quote:
          "I believe that this nation should commit itself to achieving the goal, before this decade is out, of landing a man on the moon and returning him safely to the earth.",
        contextAfter:
          "No single space project in this period will be more impressive to mankind, or more important for the long-range exploration of space; and none will be so difficult or expensive to accomplish.",
      },
      {
        kind: "source",
        type: "speech",
        title: "Address at Rice University on the Nation’s Space Effort",
        who: "John F. Kennedy",
        where: "The American Presidency Project",
        date: "1962-09-12",
        url: UCSB_RICE,
        quote:
          "We choose to go to the moon in this decade and do the other things, not because they are easy, but because they are hard, because that goal will serve to organize and measure the best of our energies and skills, because that challenge is one that we are willing to accept, one we are unwilling to postpone, and one which we intend to win, and the others, too.",
      },
      note(
        "In public, the reason is the challenge itself. Ten weeks later, in a closed meeting with NASA’s administrator, James Webb, he says it differently.",
      ),
      {
        kind: "source",
        type: "audio",
        title: "Transcript of Presidential Meeting in the Cabinet Room of the White House",
        who: "John F. Kennedy",
        where: "NASA History Office",
        locator: "p. 17",
        date: "1962-11-21",
        url: WEBB,
        quote: "Everything that we do ought to really be tied into getting onto the Moon ahead of the Russians.",
      },
      {
        kind: "source",
        type: "audio",
        title: "Transcript of Presidential Meeting in the Cabinet Room of the White House",
        who: "John F. Kennedy",
        where: "NASA History Office",
        locator: "p. 18",
        date: "1962-11-21",
        url: WEBB,
        quote:
          "Now, this may not change anything about that schedule, but at least we ought to be clear, otherwise we shouldn’t be spending this kind of money because I’m not that interested in space.",
      },
      note(
        "So the honest answer depends on who was listening. In private the reason was winning. In public it was the challenge. And what finally landed carried a third message.",
      ),
      {
        kind: "source",
        type: "image",
        title: "Apollo 11 plaque",
        who: "NASA",
        where: "NASA Science",
        date: "1969-07",
        url: PLAQUE,
        quote: "Here men from the planet Earth first set foot upon the moon, July 1969 A.D. We came in peace for all mankind.",
      },
      note(
        "One program, three audiences: a memo about winning, a speech about the challenge, a plaque about peace. None of them is false. Each tells you who it was written for.",
      ),
    ],
  },
  {
    title: "Eisenhower’s last warning",
    question: "Why did a five-star general warn America about its own military?",
    steps: [
      note(
        "Most people know one phrase from this story. I wanted to see where it came from, so the path starts eight years earlier, in Eisenhower’s first months as president.",
      ),
      {
        kind: "source",
        type: "speech",
        title: "The Chance for Peace",
        who: "Dwight D. Eisenhower",
        where: "Address to the American Society of Newspaper Editors · The American Presidency Project",
        date: "1953-04-16",
        url: CHANCE,
        quote:
          "Every gun that is made, every warship launched, every rocket fired signifies, in the final sense, a theft from those who hunger and are not fed, those who are cold and are not clothed.",
        contextAfter: "This world in arms is not spending money alone.",
      },
      note(
        "That’s an argument about cost: weapons are paid for with things people need. In 1961, on his way out, he makes a different argument, about power.",
      ),
      {
        kind: "source",
        type: "speech",
        title: "Farewell Address",
        who: "Dwight D. Eisenhower",
        where: "National Archives, Milestone Documents",
        date: "1961-01-17",
        url: FAREWELL,
        quote: "This conjunction of an immense military establishment and a large arms industry is new in the American experience.",
      },
      {
        kind: "source",
        type: "speech",
        title: "Farewell Address",
        who: "Dwight D. Eisenhower",
        where: "National Archives, Milestone Documents",
        date: "1961-01-17",
        url: FAREWELL,
        quote:
          "In the councils of government, we must guard against the acquisition of unwarranted influence, whether sought or unsought, by the military-industrial complex. The potential for the disastrous rise of misplaced power exists and will persist.",
        contextAfter: "We must never let the weight of this combination endanger our liberties or democratic processes.",
      },
      note(
        "“Whether sought or unsought” is the phrase I keep rereading. He isn’t describing a plot. He’s saying the influence comes from the arrangement itself, whatever anyone intends.",
      ),
      {
        kind: "source",
        type: "speech",
        title: "Farewell Address",
        who: "Dwight D. Eisenhower",
        where: "National Archives, Milestone Documents",
        date: "1961-01-17",
        url: FAREWELL,
        quote:
          "Only an alert and knowledgeable citizenry can compel the proper meshing of the huge industrial and military machinery of defense with our peaceful methods and goals, so that security and liberty may prosper together.",
      },
      note("The part almost nobody quotes comes a little later in the same speech, and it’s about scholars, not soldiers."),
      {
        kind: "source",
        type: "speech",
        title: "Farewell Address",
        who: "Dwight D. Eisenhower",
        where: "National Archives, Milestone Documents",
        date: "1961-01-17",
        url: FAREWELL,
        quote:
          "The prospect of domination of the nation's scholars by Federal employment, project allocations, and the power of money is ever present and is gravely to be regarded.",
      },
      note(
        "Read in order, the two speeches make one argument in two halves: arms cost what we could have built instead, and the system that builds them can steer a country if nobody is watching. Both times, his answer is the public paying attention.",
      ),
    ],
  },
  {
    title: "Darwin, Wallace and the same idea",
    question: "What did Darwin do when someone else reached his idea first?",
    steps: [
      note(
        "In June 1858 Darwin opened an essay from Alfred Russel Wallace, written half a world away. It laid out the idea Darwin had been quietly building for years. Here is the essay, and Darwin’s letters in the days after.",
      ),
      {
        kind: "source",
        type: "article",
        title: "On the Tendency of Varieties to Depart Indefinitely From the Original Type",
        who: "Alfred Russel Wallace",
        where: "Journal of the Proceedings of the Linnean Society, vol. 3 · text from The Alfred Russel Wallace Page",
        locator: "pp. 53–62",
        date: "1858-02",
        url: WALLACE,
        quote: "The life of wild animals is a struggle for existence.",
      },
      {
        kind: "source",
        type: "letter",
        title: "Letter to Charles Lyell",
        who: "Charles Darwin",
        where: "Darwin Correspondence Project, letter 2285",
        date: "1858-06-18",
        url: LYELL_18,
        quote:
          "I never saw a more striking coincidence. if Wallace had my M.S. sketch written out in 1842 he could not have made a better short abstract!",
      },
      {
        kind: "source",
        type: "letter",
        title: "Letter to Charles Lyell",
        who: "Charles Darwin",
        where: "Darwin Correspondence Project, letter 2285",
        date: "1858-06-18",
        url: LYELL_18,
        quote: "So all my originality, whatever it may amount to, will be smashed.",
      },
      note("He could have rushed his own version into print. A week later he wrote to Lyell again."),
      {
        kind: "source",
        type: "letter",
        title: "Letter to Charles Lyell",
        who: "Charles Darwin",
        where: "Darwin Correspondence Project, letter 2294",
        locator: "Date supplied by the editors",
        date: "1858-06-25",
        url: LYELL_25,
        quote:
          "I would far rather burn my whole book than that he or any man shd. think that I had behaved in a paltry spirit.",
      },
      note(
        "What happened next is its own rabbit hole: on 1 July 1858 Wallace’s essay was read at the Linnean Society together with extracts from Darwin, and both names went on the idea.",
      ),
    ],
  },
];
