import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  addCohortComment,
  buildAttachmentMetadata,
  createCohortPost,
  deleteCohortPost,
  getCohortBootstrap,
  getCohortLeaderboards,
  getCohortMessages,
  rsvpCohortEvent,
  sendCohortMessage,
  toggleCohortLessonComplete,
  toggleCohortPostLike,
  togglePinCohortPost,
  voteCohortPoll,
} from '../../services/cohortService';
import {
  CohortAboutInfo,
  CohortAttachment,
  CohortCalendarEvent,
  CohortCourse,
  CohortDirectThread,
  CohortLevelDefinition,
  CohortLiveSession,
  CohortMember,
  CohortPost,
  CohortPostCategory,
  CohortResourceItem,
  CohortSummaryStats,
  DiscoverCommunity,
} from './cohortTypes';

export const COHORT_LEVELS: CohortLevelDefinition[] = [
  { level: 1, title: 'Candidate', minPoints: 0, unlockHint: 'Joined cohort workspace' },
  { level: 2, title: 'Active Drafter', minPoints: 80, unlockHint: 'First essay & comment submitted' },
  { level: 3, title: 'Band 6.5 Climber', minPoints: 180, unlockHint: 'Consistent weekly practice' },
  { level: 4, title: 'Band 7.0 Contender', minPoints: 300, unlockHint: 'Completed 5+ scored drills' },
  { level: 5, title: 'Structured Thinker', minPoints: 450, unlockHint: 'Strong Task 2 cohesion checks' },
  { level: 6, title: 'Band 7.5 Challenger', minPoints: 640, unlockHint: 'Top 20% batch participation' },
  { level: 7, title: 'Fluent Examiner', minPoints: 860, unlockHint: 'Speaking + Writing consistency' },
  { level: 8, title: 'Band 8.0 Scholar', minPoints: 1120, unlockHint: 'Peer-helpful exemplar author' },
  { level: 9, title: 'Band 8.5+ Fellow', minPoints: 1450, unlockHint: 'Distinguished cohort benchmark' },
];

export const INITIAL_POSTS: CohortPost[] = [
  {
    id: 'post-pinned-1',
    authorId: 'inst-rafiq',
    authorName: 'Dr. Rafiqul Islam',
    authorInitials: 'RI',
    role: 'instructor',
    levelLabel: 'Instructor',
    category: 'Announcements',
    title: 'Week 4 Focus: Eliminating Under-Developed Second Arguments in Task 2',
    body:
      'Review this week’s annotated Band 8.0 essay sheet before tonight’s 8:30 PM live review. Most 6.5 essays lose Task Response marks in Body Paragraph 2 by listing two examples without explaining the causal mechanism. Listen to the 2-minute breakdown below and bring your draft thesis.',
    createdAtLabel: 'Pinned · 4h ago',
    timestampMs: Date.now() - 4 * 3600 * 1000,
    isPinned: true,
    likes: 38,
    attachment: {
      type: 'audio',
      title: '2:15 Voice Note from Instructor — Task 2 Cohesion Tip',
      durationLabel: '2:15',
      durationSeconds: 135,
      transcriptSnippet:
        'Use "This reduces X because..." instead of stacking three examples. One fully extended mechanism scores higher for Task Response.',
      meta: 'Cam18_Paraphrasing_Sheet.pdf',
    },
    comments: [
      {
        id: 'c-pin-1',
        authorId: 'stu-tahsina',
        authorName: 'Tahsina Karim',
        authorInitials: 'TK',
        role: 'student',
        levelLabel: 'Level 6 · Band 7.5',
        body: 'The before/after body paragraph rewrite in page 2 made the topic sentence rule much clearer. Thank you sir!',
        createdAtLabel: '3h ago',
        upvotes: 7,
      },
      {
        id: 'c-pin-2',
        authorId: 'inst-rafiq',
        authorName: 'Dr. Rafiqul Islam',
        authorInitials: 'RI',
        role: 'instructor',
        levelLabel: 'Instructor',
        body: 'Glad it helped, Tahsina. Notice how the topic sentence also avoids repeating words from the prompt verbatim.',
        createdAtLabel: '2h ago',
        upvotes: 5,
      },
    ],
  },
  {
    id: 'post-pinned-2',
    authorId: 'inst-nusrat',
    authorName: 'Nusrat Jahan',
    authorInitials: 'NJ',
    role: 'instructor',
    levelLabel: 'Instructor',
    category: 'Study Resources',
    title: 'Handout Pack: High-Precision Collocations & Hedging Verbs (Academic Writing)',
    body:
      'Updated the batch reference packet with 45 non-cliché academic collocations and hedging patterns for opinion essays. Keep this beside you when rewriting weak drafts rather than memorizing template openers.',
    createdAtLabel: 'Pinned · Yesterday',
    timestampMs: Date.now() - 22 * 3600 * 1000,
    isPinned: true,
    likes: 29,
    attachment: {
      type: 'pdf',
      title: 'Cam18_Paraphrasing_Sheet.pdf',
      meta: 'PDF · 1.4 MB · 6 pages',
    },
    comments: [
      {
        id: 'c-pin-3',
        authorId: 'stu-mahir',
        authorName: 'Mahir Chowdhury',
        authorInitials: 'MC',
        role: 'student',
        levelLabel: 'Level 5 · Band 7.0',
        body: 'Printed this out for timed practice today. The verb-noun pairings table on page 4 is super practical.',
        createdAtLabel: '16h ago',
        upvotes: 4,
      },
    ],
  },
  {
    id: 'post-1',
    authorId: 'stu-farhana',
    authorName: 'Farhana Akter',
    authorInitials: 'FA',
    role: 'student',
    levelLabel: 'Level 4 · Band 7.0',
    category: 'Writing Q&A',
    title: 'In "Discuss both views and give your own opinion", can my opinion stay subtle until the conclusion?',
    body:
      'I attempted Cambridge 18 Test 2 Task 2 today. My intro stated both sides clearly, but an AI check flagged my position as unclear in Body 1. Do IELTS examiners expect our stance inside the introduction or throughout both paragraphs?',
    createdAtLabel: '2h ago',
    timestampMs: Date.now() - 2 * 3600 * 1000,
    likes: 19,
    instructorReplyPreview: {
      instructorName: 'Dr. Rafiqul Islam',
      excerpt: 'State a clear position in your introduction and signal it again in your topic sentences—waiting until the conclusion caps Task Response at Band 6.5.',
    },
    comments: [
      {
        id: 'c-101',
        authorId: 'inst-rafiq',
        authorName: 'Dr. Rafiqul Islam',
        authorInitials: 'RI',
        role: 'instructor',
        levelLabel: 'Instructor',
        body: 'State a clear position in your introduction and signal it again in your topic sentences—waiting until the conclusion caps Task Response at Band 6.5. Even a balanced view needs to be announced early.',
        createdAtLabel: '1h ago',
        upvotes: 14,
      },
      {
        id: 'c-102',
        authorId: 'stu-saad',
        authorName: 'Saadman Sakib',
        authorInitials: 'SS',
        role: 'student',
        levelLabel: 'Level 5 · Band 7.0',
        body: 'Also using "While proponents of X argue..." helps make your leaning obvious right from Body 1.',
        createdAtLabel: '42m ago',
        upvotes: 3,
      },
    ],
  },
  {
    id: 'post-2',
    authorId: 'stu-zayed',
    authorName: 'Zayed Hossain',
    authorInitials: 'ZH',
    role: 'student',
    levelLabel: 'Level 3 · Band 6.5',
    category: 'Speaking Practice',
    title: 'How do you avoid pausing mid-sentence on unfamiliar Speaking Part 3 abstract prompts?',
    body:
      'Yesterday during my mock speaking clinic I got asked about urban noise legislation and froze for 3 seconds twice. Are there natural buy-time phrases that do not sound memorized to the examiner?',
    createdAtLabel: '5h ago',
    timestampMs: Date.now() - 5 * 3600 * 1000,
    likes: 24,
    attachment: {
      type: 'poll',
      pollQuestion: 'Which fluency strategy helps you most in Part 3?',
      pollOptions: [
        { id: 'opt-1', label: 'Reframe question with a real contrast ("Compared to a decade ago...")', votes: 21 },
        { id: 'opt-2', label: 'Lead with a cautious claim ("It depends largely on city density...")', votes: 16 },
        { id: 'opt-3', label: 'Give a concrete local example first, then generalize', votes: 9 },
      ],
      votedOptionId: null,
    },
    instructorReplyPreview: {
      instructorName: 'Nusrat Jahan',
      excerpt: 'Pause silently for 1 beat before answering—silent planning looks thoughtful, whereas repeated "uh / basically" lowers Fluency.',
    },
    comments: [
      {
        id: 'c-201',
        authorId: 'inst-nusrat',
        authorName: 'Nusrat Jahan',
        authorInitials: 'NJ',
        role: 'instructor',
        levelLabel: 'Instructor',
        body: 'Pause silently for 1 beat before answering—silent planning looks thoughtful, whereas repeated "uh / basically" lowers Fluency. Also start with a real-world anchor like Dhaka traffic policy before abstracting.',
        createdAtLabel: '3h ago',
        upvotes: 11,
      },
    ],
  },
  {
    id: 'post-3',
    authorId: 'stu-tahsina',
    authorName: 'Tahsina Karim',
    authorInitials: 'TK',
    role: 'student',
    levelLabel: 'Level 6 · Band 7.5',
    category: 'Band 8+ Samples',
    title: 'Writing Exemplar: Scored Band 8.0 Academic Task 1 (Mixed Bar & Line Chart)',
    body:
      'Sharing my teacher-reviewed Cambridge 17 Test 3 Task 1 script after fixing my overview paragraph. The biggest jump came from grouping countries by trajectory instead of narrating year by year.',
    createdAtLabel: '1d ago',
    timestampMs: Date.now() - 28 * 3600 * 1000,
    likes: 47,
    attachment: {
      type: 'image',
      title: 'Annotated_Task1_Band8_Script.png',
      imageCaption: 'Marked Band 8.0 — Clear overview grouping + accurate comparative proportion markers',
    },
    comments: [
      {
        id: 'c-301',
        authorId: 'stu-farhana',
        authorName: 'Farhana Akter',
        authorInitials: 'FA',
        role: 'student',
        levelLabel: 'Level 4 · Band 7.0',
        body: 'Grouping by trajectory instead of chronology saved me 4 minutes in practice today. Super clean overview!',
        createdAtLabel: '14m ago',
        upvotes: 6,
      },
    ],
  },
  {
    id: 'post-4',
    authorId: 'stu-mahir',
    authorName: 'Mahir Chowdhury',
    authorInitials: 'MC',
    role: 'student',
    levelLabel: 'Level 5 · Band 7.0',
    category: 'Study Resources',
    title: 'Reading Passage 3 False vs Not Given Checklist — 12 Cambridge Examples',
    body:
      'Compiled every tricky False vs Not Given question from Cambridge 15–18 where students mistake contradiction for absence of evidence. Drop your toughest passage question below.',
    createdAtLabel: '2d ago',
    timestampMs: Date.now() - 48 * 3600 * 1000,
    likes: 33,
    attachment: {
      type: 'pdf',
      title: 'TFNG_Contradiction_Matrix_Cam15_18.pdf',
      meta: 'PDF · 820 KB · 4 pages',
    },
    comments: [],
  },
];

export const INITIAL_LIVE_SESSION: CohortLiveSession = {
  id: 'live-sess-1',
  title: 'Task 2 Double-Question Structure & Live Essay Review',
  dateTimeLabel: 'Tonight · 8:30 PM BST',
  instructorName: 'Dr. Rafiqul Islam',
  secondsUntilStart: 2 * 3600 + 14 * 60 + 38,
  meetingUrl: '#live-session-room',
  reminderSet: false,
  prepTasks: [
    { id: 'prep-1', label: 'Review Cam 18 Test 2 prompt', completed: true },
    { id: 'prep-2', label: 'Submit 250-word intro & Body 1 draft', completed: false },
    { id: 'prep-3', label: 'Read Cam18_Paraphrasing_Sheet p.1–2', completed: false },
  ],
};

export const INITIAL_RESOURCES: CohortResourceItem[] = [
  {
    id: 'res-1',
    title: 'Batch Syllabus PDF',
    fileName: 'Cohort_8_Week_Syllabus.pdf',
    category: 'Curriculum',
    sizeLabel: '1.1 MB',
    summary: 'Complete 8-week schedule mapping Listening, Reading, Writing, and Speaking clinics.',
  },
  {
    id: 'res-2',
    title: 'Writing Rubric Guide',
    fileName: 'IELTS_Band_7_to_8_Descriptors.pdf',
    category: 'Writing',
    sizeLabel: '940 KB',
    summary: 'Examiner checklist covering Task Response, Cohesion & Coherence, Lexical Resource, and GRA.',
  },
  {
    id: 'res-3',
    title: 'Speaking Cue Card Bank',
    fileName: 'Quarter_4_Cue_Cards_Part2_3.pdf',
    category: 'Speaking',
    sizeLabel: '1.8 MB',
    summary: '36 current Part 2 cue cards paired with Band 8 follow-up questions for Part 3 clinics.',
  },
  {
    id: 'res-4',
    title: 'Official Exam Dates',
    fileName: 'IDP_BC_Dhaka_Exam_Calendar.pdf',
    category: 'Logistics',
    sizeLabel: '420 KB',
    summary: 'Upcoming British Council & IDP computer-delivered test windows and registration deadlines.',
  },
];

export const INITIAL_COURSES: CohortCourse[] = [
  {
    id: 'course-wt2',
    title: 'Academic Writing Task 2 Mastery',
    description: 'Argument design, paragraph extension, and examiner-verified Band 7.5+ coherence patterns.',
    instructorName: 'Dr. Rafiqul Islam',
    coverVariant: 'grid',
    lessonCount: 8,
    pdfCount: 4,
    modules: [
      {
        id: 'mod-wt2-1',
        title: 'Module 1: Question Deconstruction & Thesis Clarity',
        lessons: [
          {
            id: 'les-wt2-1',
            title: 'Distinguishing Opinion, Discussion & Double-Question Prompts',
            contentType: 'video',
            durationLabel: '18:40',
            completed: true,
            summary: 'How prompt phrasing determines paragraph balance and thesis precision.',
            chapters: [
              { time: '00:00', label: 'Why generic templates trigger Band 6.0 caps' },
              { time: '05:20', label: 'Opinion vs Discussion essay blueprints' },
              { time: '12:10', label: 'Live critique of 3 student introductions' },
            ],
            bodyParagraphs: [
              'Most students start writing within 60 seconds of reading the prompt and miss a secondary constraint (e.g., "to what extent" vs "why this happens and how to solve it").',
              'Before drafting, circle the instruction verbs and write a one-line direct answer to every question clause. That sentence becomes the spine of your thesis statement.',
            ],
            attachments: [{ name: 'Prompt_Taxonomy_Checklist.pdf', size: '640 KB' }],
          },
          {
            id: 'les-wt2-2',
            title: 'Writing Concise 2-Sentence Introductions Under 5 Minutes',
            contentType: 'text',
            durationLabel: '9 min read',
            completed: true,
            summary: 'Paraphrase accurately without synonym distortion, then state a clear position.',
            bodyParagraphs: [
              'An effective IELTS introduction needs only two crisp sentences: a faithful contextual paraphrase and a direct thesis statement.',
              'Avoid inflated dictionary synonyms ("youthful citizens" for "children") that hurt Lexical Resource naturalness.',
            ],
            attachments: [{ name: 'Intro_Rewrite_Drill.pdf', size: '510 KB' }],
          },
        ],
      },
      {
        id: 'mod-wt2-2',
        title: 'Module 2: Extending Body Paragraphs & Cohesion',
        lessons: [
          {
            id: 'les-wt2-3',
            title: 'PEEL vs Causal Chaining: Scoring 7.5+ on Task Response',
            contentType: 'video',
            durationLabel: '24:15',
            completed: false,
            summary: 'Replacing list-style arguments with one deeply extended cause-and-effect chain.',
            chapters: [
              { time: '00:00', label: 'Point-Explain-Example-Link anatomy' },
              { time: '09:45', label: 'Converting a Band 6.0 paragraph to Band 8.0' },
              { time: '18:30', label: 'Avoiding mechanical linkers ("Firstly, Secondly")' },
            ],
            bodyParagraphs: [
              'When an examiner comments "ideas are relevant but inadequately developed", it means you jumped to a conclusion without stating the intermediate step.',
              'Ask "why does this happen in practice?" twice inside every paragraph before introducing a grounded example.',
            ],
            attachments: [{ name: 'Cam18_Paraphrasing_Sheet.pdf', size: '1.4 MB' }],
          },
          {
            id: 'les-wt2-4',
            title: 'Instructor Audio Walkthrough: Referential Cohesion Tips',
            contentType: 'audio',
            durationLabel: '07:50',
            completed: false,
            summary: 'Using pronouns, demonstratives ("This shift..."), and lexical chains cleanly.',
            bodyParagraphs: [
              'Listen carefully to how Band 8+ scripts tie sentences together using "Such interventions" and "This fiscal burden" rather than repeating "Moreover" at the start of every line.',
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'course-speaking',
    title: 'Speaking Part 2 & 3 Fluency Lab',
    description: 'Structuring 2-minute cue cards naturally and defending abstract viewpoints in Part 3.',
    instructorName: 'Nusrat Jahan',
    coverVariant: 'waves',
    lessonCount: 6,
    pdfCount: 3,
    modules: [
      {
        id: 'mod-sp-1',
        title: 'Module 1: 60-Second Cue Card Planning',
        lessons: [
          {
            id: 'les-sp-1',
            title: 'The Past–Present–Future Anchor for Any Part 2 Prompt',
            contentType: 'video',
            durationLabel: '16:10',
            completed: true,
            summary: 'Speak comfortably for the full 2 minutes without running out of ideas at 75 seconds.',
            chapters: [
              { time: '00:00', label: 'Using the 1-minute scratchpad effectively' },
              { time: '06:30', label: 'Shifting effortlessly from story to reflection' },
            ],
            bodyParagraphs: [
              'Write 6–8 noun/verb triggers during preparation rather than full sentences. Anchor your closing 30 seconds in how that event changed your view today.',
            ],
            attachments: [{ name: 'Cue_Card_Anchor_Templates.pdf', size: '780 KB' }],
          },
          {
            id: 'les-sp-2',
            title: 'Natural Discourse Markers & Intonation Recovery',
            contentType: 'pdf',
            durationLabel: '12 min study',
            completed: false,
            summary: 'Self-correction techniques and natural lexical upgrades for Band 7.5+.',
            bodyParagraphs: [
              'Occasional self-correction is normal in native speech. Repair cleanly using "what I mean is..." instead of apologizing repeatedly.',
            ],
            attachments: [{ name: 'Speaking_Discourse_Markers.pdf', size: '920 KB' }],
          },
        ],
      },
    ],
  },
  {
    id: 'course-reading',
    title: 'Reading TFNG & Matching Strategies',
    description: 'High-speed scanning workflows for Matching Headings, TFNG, and Passage 3 inference.',
    instructorName: 'Mahmud Hasan',
    coverVariant: 'lines',
    lessonCount: 7,
    pdfCount: 4,
    modules: [
      {
        id: 'mod-rd-1',
        title: 'Module 1: Logic Traps in True / False / Not Given',
        lessons: [
          {
            id: 'les-rd-1',
            title: 'Qualifiers, Quantifiers & Direct Contradictions',
            contentType: 'video',
            durationLabel: '21:05',
            completed: true,
            summary: 'Distinguishing missing comparisons (Not Given) from factual opposites (False).',
            chapters: [
              { time: '00:00', label: 'Most / Some / All trap words' },
              { time: '11:40', label: 'Cambridge 17 Passage 2 walkthrough' },
            ],
            bodyParagraphs: [
              'If the passage describes X and Y separately without comparing their effectiveness, any comparative claim in the question is Not Given.',
            ],
            attachments: [{ name: 'TFNG_Contradiction_Matrix_Cam15_18.pdf', size: '820 KB' }],
          },
          {
            id: 'les-rd-2',
            title: 'Matching Headings Without Re-Reading Whole Paragraphs',
            contentType: 'text',
            durationLabel: '11 min read',
            completed: false,
            summary: 'Read opening claims, pivot markers ("However", "Yet"), and closing synthesis.',
            bodyParagraphs: [
              'Focus on why the paragraph exists in the passage’s argument rather than matching isolated nouns.',
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'course-archive',
    title: 'Recorded Live Class Archive',
    description: 'Full recordings and timestamped Q&A replays from past evening batch workshops.',
    instructorName: 'Faculty Panel',
    coverVariant: 'steps',
    lessonCount: 5,
    pdfCount: 2,
    modules: [
      {
        id: 'mod-ar-1',
        title: 'December Live Workshop Replays',
        lessons: [
          {
            id: 'les-ar-1',
            title: 'Replay: Task 1 Process Diagram & Passive Sequencing Clinic',
            contentType: 'video',
            durationLabel: '54:20',
            completed: false,
            summary: 'Full 55-minute evening workshop covering overview grouping and stage transitions.',
            chapters: [
              { time: '00:00', label: 'Intro & common diagram errors' },
              { time: '19:15', label: 'Natural passive voice sequencing' },
              { time: '38:00', label: 'Batch student live Q&A' },
            ],
            bodyParagraphs: [
              'Watch how four distinct stages were merged into two logical overview sentences to satisfy Band 8 Task Achievement criteria.',
            ],
          },
        ],
      },
    ],
  },
];

export const INITIAL_CALENDAR_EVENTS: CohortCalendarEvent[] = [
  {
    id: 'ev-1',
    title: 'Task 2 Double-Question Structure & Live Essay Review',
    dateIso: '2026-12-13',
    timeLabel: '8:30 PM BST',
    category: 'Live Class',
    instructor: 'Dr. Rafiqul Islam',
    description: 'Live 75-minute workshop walking through three batch submissions line by line.',
    prepTask: 'Submit a 250-word intro and Body 1 draft before 7:00 PM BST.',
    meetingLink: 'Cohort Live Studio — Room A',
    rsvped: true,
    reminderSet: true,
  },
  {
    id: 'ev-2',
    title: 'Speaking Part 2 & 3 Timed Mock Clinic (1-on-1 Slots)',
    dateIso: '2026-12-15',
    timeLabel: '7:00 PM BST',
    category: 'Speaking Clinic',
    instructor: 'Nusrat Jahan',
    description: '12-minute simulated interview slots with immediate lexical and fluency scoring.',
    prepTask: 'Prepare Cue Cards #14–#18 from the Quarter 4 Cue Card Bank.',
    meetingLink: 'Cohort Speaking Breakout Room',
    rsvped: false,
    reminderSet: false,
  },
  {
    id: 'ev-3',
    title: 'Cambridge 18 Full Mock Exam (Listening + Reading + Writing)',
    dateIso: '2026-12-18',
    timeLabel: '3:00 PM BST',
    category: 'Mock Exam',
    instructor: 'Faculty Proctor Team',
    description: 'Timed 2h 40m full computer-delivered simulation synced to your Coaching Workspace.',
    prepTask: 'Verify audio headset and complete Reading Passage 3 drill beforehand.',
    meetingLink: 'Full Mock Hub · Exam #18-4',
    rsvped: true,
    reminderSet: false,
  },
  {
    id: 'ev-4',
    title: 'Writing Task 1 + Task 2 Portfolio Submission Cutoff',
    dateIso: '2026-12-20',
    timeLabel: '11:59 PM BST',
    category: 'Submission Deadline',
    instructor: 'Dr. Rafiqul Islam',
    description: 'Weekly mandatory submission window for instructor-verified band overrides.',
    prepTask: 'Upload typed essay or Paper Camera OCR scan inside Writing Exam.',
    rsvped: false,
    reminderSet: true,
  },
  {
    id: 'ev-5',
    title: 'Reading Section 3 Inference & Matching Workshop',
    dateIso: '2026-12-22',
    timeLabel: '8:30 PM BST',
    category: 'Live Class',
    instructor: 'Mahmud Hasan',
    description: 'Deep dive into academic passage structures, attitude identification, and pacing.',
    prepTask: 'Attempt Passage 3 of Mock Test 02 under an 18-minute timer.',
    meetingLink: 'Cohort Live Studio — Room A',
    rsvped: false,
    reminderSet: false,
  },
  {
    id: 'ev-6',
    title: 'Holiday Speaking Partner Speed Rounds',
    dateIso: '2026-12-26',
    timeLabel: '6:30 PM BST',
    category: 'Speaking Clinic',
    instructor: 'Nusrat Jahan',
    description: 'Peer-paired Part 1 & Part 3 sprints reviewed live by instructors.',
    prepTask: 'Review 10 natural hedging expressions before joining.',
    meetingLink: 'Cohort Speaking Lounge',
    rsvped: false,
    reminderSet: false,
  },
];

export const INITIAL_MEMBERS: CohortMember[] = [
  {
    id: 'inst-rafiq',
    name: 'Dr. Rafiqul Islam',
    initials: 'RI',
    role: 'instructor',
    level: 9,
    bandLabel: 'Lead Examiner · Band 8.5',
    targetBand: 9.0,
    isOnline: true,
    bio: '14 years coaching Academic Writing & Task Response calibration across Dhaka & UK applicants.',
    joinedLabel: 'Jan 2024',
    joinedOrder: 1,
    pointsAllTime: 2480,
    points30d: 490,
    points7d: 140,
    location: 'Dhaka, Bangladesh',
    batchScope: 'batch',
  },
  {
    id: 'inst-nusrat',
    name: 'Nusrat Jahan',
    initials: 'NJ',
    role: 'instructor',
    level: 9,
    bandLabel: 'Speaking Specialist · Band 8.5',
    targetBand: 9.0,
    isOnline: true,
    bio: 'Speaking fluency & pronunciation mentor focused on spontaneous Part 3 argumentation.',
    joinedLabel: 'Mar 2024',
    joinedOrder: 2,
    pointsAllTime: 2140,
    points30d: 410,
    points7d: 115,
    location: 'Dhaka, Bangladesh',
    batchScope: 'batch',
  },
  {
    id: 'inst-mahmud',
    name: 'Mahmud Hasan',
    initials: 'MH',
    role: 'admin',
    level: 8,
    bandLabel: 'Reading Lead · Band 8.5',
    targetBand: 8.5,
    isOnline: false,
    bio: 'Curriculum coordinator & Reading Passage 3 logic instructor.',
    joinedLabel: 'Jun 2024',
    joinedOrder: 3,
    pointsAllTime: 1890,
    points30d: 320,
    points7d: 85,
    location: 'Dhaka, Bangladesh',
    batchScope: 'institute',
  },
  {
    id: 'stu-tahsina',
    name: 'Tahsina Karim',
    initials: 'TK',
    role: 'student',
    level: 6,
    bandLabel: 'Band 7.5',
    targetBand: 8.0,
    isOnline: true,
    bio: 'MSc Data Analytics applicant aiming for Writing 7.5+.',
    joinedLabel: 'Oct 2026',
    joinedOrder: 4,
    pointsAllTime: 790,
    points30d: 365,
    points7d: 165,
    location: 'Banani, Dhaka',
    batchScope: 'batch',
  },
  {
    id: 'stu-saad',
    name: 'Saadman Sakib',
    initials: 'SS',
    role: 'student',
    level: 5,
    bandLabel: 'Band 7.0',
    targetBand: 7.5,
    isOnline: true,
    bio: 'Focusing on Listening Section 4 note completion & Task 2 cohesion.',
    joinedLabel: 'Oct 2026',
    joinedOrder: 5,
    pointsAllTime: 640,
    points30d: 310,
    points7d: 135,
    location: 'Dhanmondi, Dhaka',
    batchScope: 'batch',
  },
  {
    id: 'stu-mahir',
    name: 'Mahir Chowdhury',
    initials: 'MC',
    role: 'student',
    level: 5,
    bandLabel: 'Band 7.0',
    targetBand: 7.5,
    isOnline: false,
    bio: 'Compiling Cambridge 15–18 Reading TFNG patterns and lexical drills.',
    joinedLabel: 'Oct 2026',
    joinedOrder: 6,
    pointsAllTime: 585,
    points30d: 270,
    points7d: 110,
    location: 'Uttara, Dhaka',
    batchScope: 'batch',
  },
  {
    id: 'stu-farhana',
    name: 'Farhana Akter',
    initials: 'FA',
    role: 'student',
    level: 4,
    bandLabel: 'Band 7.0',
    targetBand: 7.5,
    isOnline: true,
    bio: 'Targeting Melbourne Master of Finance; practicing daily Task 2 outlines.',
    joinedLabel: 'Nov 2026',
    joinedOrder: 7,
    pointsAllTime: 465,
    points30d: 245,
    points7d: 98,
    location: 'Mirpur, Dhaka',
    batchScope: 'batch',
  },
  {
    id: 'stu-nafisa',
    name: 'Nafisa Rahman',
    initials: 'NR',
    role: 'student',
    level: 4,
    bandLabel: 'Band 6.5',
    targetBand: 7.5,
    isOnline: true,
    bio: 'Daily AI Speaking Partner drills + Part 1 fluency tuning.',
    joinedLabel: 'Nov 2026',
    joinedOrder: 8,
    pointsAllTime: 410,
    points30d: 220,
    points7d: 90,
    location: 'Gulshan, Dhaka',
    batchScope: 'institute',
  },
  {
    id: 'stu-zayed',
    name: 'Zayed Hossain',
    initials: 'ZH',
    role: 'student',
    level: 3,
    bandLabel: 'Band 6.5',
    targetBand: 7.0,
    isOnline: false,
    bio: 'Building Speaking confidence & Task 1 comparative vocabulary.',
    joinedLabel: 'Nov 2026',
    joinedOrder: 9,
    pointsAllTime: 375,
    points30d: 195,
    points7d: 82,
    location: 'Bashundhara, Dhaka',
    batchScope: 'batch',
  },
  {
    id: 'stu-me',
    name: 'You (Current Candidate)',
    initials: 'ME',
    role: 'student',
    level: 4,
    bandLabel: 'Band 7.0',
    targetBand: 7.5,
    isOnline: true,
    bio: 'Active batch candidate working toward balanced 7.5+ across all 4 modules.',
    joinedLabel: 'Nov 2026',
    joinedOrder: 10,
    pointsAllTime: 340,
    points30d: 180,
    points7d: 76,
    location: 'Dhaka, Bangladesh',
    batchScope: 'batch',
  },
  {
    id: 'stu-arafat',
    name: 'Arafat Kabir',
    initials: 'AK',
    role: 'student',
    level: 3,
    bandLabel: 'Band 6.5',
    targetBand: 7.5,
    isOnline: true,
    bio: 'Evening batch candidate focusing on Listening distraction traps.',
    joinedLabel: 'Dec 2026',
    joinedOrder: 11,
    pointsAllTime: 290,
    points30d: 170,
    points7d: 68,
    location: 'Chattogram',
    batchScope: 'institute',
  },
  {
    id: 'stu-samira',
    name: 'Samira Tasnim',
    initials: 'ST',
    role: 'student',
    level: 3,
    bandLabel: 'Band 6.0',
    targetBand: 7.0,
    isOnline: false,
    bio: 'Improving complex sentence variety & cohesive device balance.',
    joinedLabel: 'Dec 2026',
    joinedOrder: 12,
    pointsAllTime: 240,
    points30d: 145,
    points7d: 54,
    location: 'Sylhet',
    batchScope: 'institute',
  },
];

export const INITIAL_THREADS: CohortDirectThread[] = [
  {
    id: 'dm-rafiq',
    participantId: 'inst-rafiq',
    participantName: 'Dr. Rafiqul Islam',
    participantInitials: 'RI',
    participantRole: 'instructor',
    participantSubtitle: 'Lead Writing Instructor',
    isOnline: true,
    unreadCount: 1,
    messages: [
      {
        id: 'msg-1',
        senderId: 'inst-rafiq',
        senderName: 'Dr. Rafiqul Islam',
        senderInitials: 'RI',
        isMe: false,
        body: 'I reviewed your Task 2 Body 1 draft. Your thesis is much clearer now—make sure to bring one counter-example for tonight’s workshop.',
        timestampLabel: '24m ago',
      },
    ],
  },
  {
    id: 'dm-nusrat',
    participantId: 'inst-nusrat',
    participantName: 'Nusrat Jahan',
    participantInitials: 'NJ',
    participantRole: 'instructor',
    participantSubtitle: 'Speaking Specialist',
    isOnline: true,
    unreadCount: 1,
    messages: [
      {
        id: 'msg-2',
        senderId: 'inst-nusrat',
        senderName: 'Nusrat Jahan',
        senderInitials: 'NJ',
        isMe: false,
        body: 'Quick reminder: Sunday Part 2 clinic slots open tomorrow morning. Let me know which cue card you want to test.',
        timestampLabel: '3h ago',
      },
    ],
  },
  {
    id: 'dm-tahsina',
    participantId: 'stu-tahsina',
    participantName: 'Tahsina Karim',
    participantInitials: 'TK',
    participantRole: 'student',
    participantSubtitle: 'Level 6 · Band 7.5',
    isOnline: true,
    unreadCount: 0,
    messages: [
      {
        id: 'msg-3',
        senderId: 'stu-tahsina',
        senderName: 'Tahsina Karim',
        senderInitials: 'TK',
        isMe: false,
        body: 'Hey! Are you joining the 8:30 PM Task 2 review? Let’s compare our overview paragraphs after.',
        timestampLabel: 'Yesterday',
      },
    ],
  },
];

export const DISCOVER_COMMUNITIES: DiscoverCommunity[] = [
  {
    id: 'disc-1',
    name: 'Lexicon Executive IELTS — Farmgate',
    monogram: 'LE',
    category: 'Dhaka Coaching Centers',
    pitch: 'Daily instructor-reviewed Task 2 scripts, evening mock clinics, and live Band 7.5+ calibration.',
    memberCount: 148,
    instructorCount: 4,
    accessType: 'Verified Institute',
    branch: 'Farmgate, Dhaka',
    scheduleSummary: 'Sun / Tue / Thu · 8:30 PM BST',
    highlights: [
      'Line-by-line instructor band overrides on essays',
      'Weekly Cambridge 15–21 full simulation exams',
      '1-on-1 Speaking Part 2 & 3 mock breakouts',
    ],
    coverVariant: 'grid',
  },
  {
    id: 'disc-2',
    name: 'Banani Band 8.0 Academic Writing Cohort',
    monogram: 'BW',
    category: 'Academic Writing',
    pitch: 'Focused Task 1 data synthesis & Task 2 argumentation clinic for UK/Australian grad applicants.',
    memberCount: 94,
    instructorCount: 3,
    accessType: 'Invite Only',
    branch: 'Banani, Dhaka',
    scheduleSummary: 'Mon / Wed · 9:00 PM BST',
    highlights: [
      '48-hour annotated feedback turnaround',
      'Peer-reviewed Band 8.0 exemplar archive',
      'Weekly lexical & grammatical accuracy clinics',
    ],
    coverVariant: 'lines',
  },
  {
    id: 'disc-3',
    name: 'Uttara Speaking Fluency & Accent Studio',
    monogram: 'US',
    category: 'Speaking Clubs',
    pitch: 'Small-group Part 2 cue card drills and spontaneous Part 3 debate tables three nights a week.',
    memberCount: 112,
    instructorCount: 3,
    accessType: 'Verified Institute',
    branch: 'Uttara Sector 7, Dhaka',
    scheduleSummary: 'Sat / Mon / Wed · 7:30 PM BST',
    highlights: [
      'Live pacing & pause-elimination coaching',
      'Recorded instructor voice notes per session',
      'Updated quarterly cue card vault',
    ],
    coverVariant: 'waves',
  },
  {
    id: 'disc-4',
    name: 'Dhanmondi Intensive 6-Week Bootcamp',
    monogram: 'DI',
    category: 'Band 8+ Bootcamps',
    pitch: 'High-tempo mock simulation track for candidates sitting IDP/British Council tests within 45 days.',
    memberCount: 68,
    instructorCount: 5,
    accessType: 'Invite Only',
    branch: 'Dhanmondi 27, Dhaka',
    scheduleSummary: 'Daily drills · Fri Mega Mock',
    highlights: [
      '2 full proctored mocks every week',
      'Reading TFNG & Listening Part 4 clinic',
      'Personalised study plan synced to deadlines',
    ],
    coverVariant: 'steps',
  },
  {
    id: 'disc-5',
    name: 'Stephen Open IELTS Peer Study Commons',
    monogram: 'SO',
    category: 'Free Open Cohorts',
    pitch: 'Open study hall for independent learners sharing Reading tips, study schedules, and daily streaks.',
    memberCount: 420,
    instructorCount: 2,
    accessType: 'Free Open',
    branch: 'Global / Online',
    scheduleSummary: 'Weekly Open Q&A · Sat 8:00 PM BST',
    highlights: [
      'Community Writing & Speaking peer swaps',
      'Open library of Cambridge strategy notes',
      'Zero prerequisite — open to all learners',
    ],
    coverVariant: 'grid',
  },
  {
    id: 'disc-6',
    name: 'Chattogram Medical & Engineering IELTS Hub',
    monogram: 'CM',
    category: 'Dhaka Coaching Centers',
    pitch: 'Structured Reading & Writing sprint batches built for PLAB, AMC, and STEM graduate candidates.',
    memberCount: 83,
    instructorCount: 2,
    accessType: 'Verified Institute',
    branch: 'GEC Circle, Chattogram',
    scheduleSummary: 'Tue / Thu / Sat · 8:00 PM BST',
    highlights: [
      'Section-by-section Academic Reading clinics',
      'Targeted Writing Task 1 technical reports',
      'Instructor accountability check-ins',
    ],
    coverVariant: 'lines',
  },
];

export function buildCohortAbout(cohortName: string, monogram: string, branchLabel: string, isEnterprise: boolean): CohortAboutInfo {
  return {
    instituteName: cohortName,
    monogram,
    branch: branchLabel,
    accessType: isEnterprise ? 'Private Coaching Workspace' : 'Interactive Cohort Preview',
    scheduleSummary: 'Sun / Tue / Thu · 8:30 PM BST',
    overview: `${cohortName} unites structured live instruction, verified essay grading, and peer accountability in one focused academic workspace. Every live workshop, annotated exemplar, and pre-class preparation check stays organized around real IELTS band descriptors.`,
    introVideoTitle: 'Cohort Orientation & Band 7.5+ Assessment Standard',
    introVideoDuration: '04:20',
    leadInstructor: {
      name: 'Dr. Rafiqul Islam',
      initials: 'RI',
      title: 'Lead Academic Director & Writing Examiner Specialist',
      credentials: '14+ Years IELTS Calibration · 3,200+ Students Mentored',
      bio: 'Specializes in diagnosing hidden Task Response and Cohesion bottlenecks for candidates stuck at Band 6.5. Runs twice-weekly live essay reviews and oversees all instructor band overrides.',
    },
    includedItems: [
      '3 live instructor workshops every week with timestamped archive replays',
      'Instructor-verified Writing & Speaking scoring overrides inside Evaluation Studio',
      'Structured Classroom curriculum covering Task 1, Task 2, Reading TFNG & Speaking Part 3',
      'Downloadable paraphrase matrices, collocation packs, and quarterly cue card banks',
      'Scheduled Cambridge full mocks & 1-on-1 Speaking Clinic booking slots',
    ],
    guidelines: [
      'Share full essay prompts alongside your draft so instructors and peers evaluate Task Response fairly.',
      'Keep feedback constructive and grounded in official IELTS criteria (TR, CC, LR, GRA).',
      'Complete Before Class Prep checklists at least 60 minutes prior to live evening workshops.',
      'Do not share external spam or unauthorized commercial links inside batch threads.',
    ],
  };
}

export function buildSummaryStats(tasksDone: number, tasksTotal: number): CohortSummaryStats {
  return {
    memberCount: 148,
    onlineCount: 12,
    mentorCount: 4,
    cohortHoursThisWeek: '6.5h',
    batchStreakDays: 5,
    tasksDone,
    tasksTotal,
    avgCohortBand: '7.0',
    weeklyGoalPercent: 78,
  };
}

export function useCohortState(opts: {
  cohortKey: string;
  cohortName: string;
  userEmail?: string;
  isEnterprise?: boolean;
}) {
  const { cohortKey, cohortName, userEmail, isEnterprise = false } = opts;

  const myDisplayName = useMemo(() => {
    if (!userEmail) return 'You';
    const local = userEmail.split('@')[0] || 'Candidate';
    return local
      .replace(/[._-]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }, [userEmail]);

  const myInitials = useMemo(() => {
    const parts = myDisplayName.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return myDisplayName.slice(0, 2).toUpperCase() || 'ME';
  }, [myDisplayName]);

  const normalizedEmail = (userEmail || '').trim().toLowerCase();

  const [loading, setLoading] = useState<boolean>(isEnterprise);
  const [error, setError] = useState<string | null>(null);
  const [myRole, setMyRole] = useState<string>('student');
  const [levels, setLevels] = useState<CohortLevelDefinition[]>(COHORT_LEVELS);
  const [myStats, setMyStats] = useState<{
    points_all_time: number;
    points_30d: number;
    points_7d: number;
    level: number;
    level_title: string;
  }>({
    points_all_time: 0,
    points_30d: 0,
    points_7d: 0,
    level: 1,
    level_title: 'Candidate',
  });
  const [posts, setPosts] = useState<CohortPost[]>([]);
  const [courses, setCourses] = useState<CohortCourse[]>([]);
  const [events, setEvents] = useState<CohortCalendarEvent[]>([]);
  const [members, setMembers] = useState<CohortMember[]>([]);
  const [threads, setThreads] = useState<CohortDirectThread[]>([]);
  const [liveSession, setLiveSession] = useState<CohortLiveSession | null>(null);
  const [serverStats, setServerStats] = useState<CohortSummaryStats>(() => buildSummaryStats(0, 0));

  const deriveLiveSession = useCallback((evList: CohortCalendarEvent[]): CohortLiveSession | null => {
    if (!evList || evList.length === 0) return null;
    const nowMs = Date.now();
    const upcoming = evList.find((ev) => {
      if (ev.starts_at) {
        return Date.parse(ev.starts_at) >= nowMs - 30 * 60 * 1000;
      }
      return true;
    }) || evList[0];

    const secsUntil = upcoming.starts_at
      ? Math.max(0, Math.floor((Date.parse(upcoming.starts_at) - nowMs) / 1000))
      : upcoming.secondsUntilStart ?? 0;

    return {
      id: upcoming.id,
      title: upcoming.title,
      dateTimeLabel: upcoming.dateTimeLabel || `${upcoming.dateIso} · ${upcoming.timeLabel}`,
      instructorName: upcoming.instructor,
      secondsUntilStart: secsUntil,
      meetingUrl: upcoming.meetingLink || '#live-session-room',
      reminderSet: upcoming.reminderSet,
      prepTasks:
        upcoming.prep_checklist && upcoming.prep_checklist.length > 0
          ? upcoming.prep_checklist
          : [{ id: 'prep-default', label: upcoming.prepTask || 'Review cohort handouts', completed: false }],
    };
  }, []);

  const loadBootstrap = useCallback(async () => {
    if (!isEnterprise || !cohortKey || cohortKey === 'personal') {
      setLoading(false);
      setError(null);
      setPosts([]);
      setCourses([]);
      setEvents([]);
      setMembers([]);
      setThreads([]);
      setLiveSession(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await getCohortBootstrap(cohortKey, false);
      setMyRole(res.my_role || 'student');
      setLevels(res.levels && res.levels.length > 0 ? res.levels : COHORT_LEVELS);
      if (res.my_stats) setMyStats(res.my_stats);
      setPosts(res.posts || []);
      setCourses(res.courses || []);
      const evs = res.events || [];
      setEvents(evs);
      setLiveSession(deriveLiveSession(evs));

      const hydratedMembers = (res.members || []).map((m) => ({
        ...m,
        isMe: Boolean(normalizedEmail && m.email && m.email.toLowerCase() === normalizedEmail),
      }));
      setMembers(hydratedMembers);
      setThreads(res.threads || []);
      if (res.stats) setServerStats(res.stats);
    } catch (err: any) {
      setError(err?.message || 'Unable to load cohort workspace.');
    } finally {
      setLoading(false);
    }
  }, [isEnterprise, cohortKey, normalizedEmail, deriveLiveSession]);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  // Live countdown ticker for Next Live Session
  useEffect(() => {
    const timer = window.setInterval(() => {
      setLiveSession((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          secondsUntilStart: prev.secondsUntilStart > 0 ? prev.secondsUntilStart - 1 : 0,
        };
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cohortKey]);

  const togglePostLike = useCallback(async (postId: string) => {
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        const nextLiked = !p.likedByMe;
        return {
          ...p,
          likedByMe: nextLiked,
          likes: Math.max(0, p.likes + (nextLiked ? 1 : -1)),
        };
      })
    );
    try {
      const res = await toggleCohortPostLike(postId, { orgId: cohortKey });
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, likedByMe: res.liked, likes: res.likes_count } : p
        )
      );
    } catch (err: any) {
      toast.error(err?.message || 'Unable to update like.');
      loadBootstrap();
    }
  }, [cohortKey, loadBootstrap]);

  const votePoll = useCallback(async (postId: string, optionId: string) => {
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId || !p.attachment || p.attachment.type !== 'poll' || !p.attachment.pollOptions) {
          return p;
        }
        const prevVote = p.attachment.votedOptionId;
        if (prevVote === optionId) return p;
        const nextOptions = p.attachment.pollOptions.map((opt) => {
          if (opt.id === optionId) return { ...opt, votes: opt.votes + 1 };
          if (opt.id === prevVote) return { ...opt, votes: Math.max(0, opt.votes - 1) };
          return opt;
        });
        return {
          ...p,
          attachment: {
            ...p.attachment,
            pollOptions: nextOptions,
            votedOptionId: optionId,
          },
        };
      })
    );
    try {
      const res = await voteCohortPoll(postId, optionId, { orgId: cohortKey });
      if (res.post) {
        setPosts((prev) => prev.map((p) => (p.id === postId ? res.post : p)));
      }
    } catch (err: any) {
      toast.error(err?.message || 'Unable to submit vote.');
    }
  }, [cohortKey]);

  const addComment = useCallback(
    async (postId: string, body: string) => {
      const clean = body.trim();
      if (!clean) return;
      const tempId = `c-temp-${Date.now()}`;
      setPosts((prev) =>
        prev.map((p) => {
          if (p.id !== postId) return p;
          return {
            ...p,
            comments: [
              ...p.comments,
              {
                id: tempId,
                authorId: 'me',
                authorEmail: normalizedEmail,
                authorName: myDisplayName,
                authorInitials: myInitials,
                role: myRole === 'owner' || myRole === 'teacher' ? 'instructor' : 'student',
                levelLabel: `Level ${myStats.level} · ${myStats.level_title}`,
                body: clean,
                createdAtLabel: 'Just now',
                upvotes: 0,
              },
            ],
          };
        })
      );
      try {
        const res = await addCohortComment(postId, clean, { orgId: cohortKey });
        setPosts((prev) =>
          prev.map((p) => {
            if (p.id !== postId) return p;
            return {
              ...p,
              comments: p.comments.map((c) => (c.id === tempId ? res.comment : c)),
            };
          })
        );
      } catch (err: any) {
        toast.error(err?.message || 'Unable to post comment.');
        setPosts((prev) =>
          prev.map((p) =>
            p.id === postId
              ? { ...p, comments: p.comments.filter((c) => c.id !== tempId) }
              : p
          )
        );
      }
    },
    [cohortKey, myDisplayName, myInitials, myRole, myStats.level, myStats.level_title, normalizedEmail]
  );

  const createPost = useCallback(
    async (input: {
      title: string;
      body: string;
      category: CohortPostCategory;
      attachment?: CohortAttachment;
    }) => {
      const tempId = `post-temp-${Date.now()}`;
      const optimistic: CohortPost = {
        id: tempId,
        authorId: 'me',
        authorEmail: normalizedEmail,
        authorName: myDisplayName,
        authorInitials: myInitials,
        role: myRole === 'owner' || myRole === 'teacher' ? 'instructor' : 'student',
        levelLabel: `Level ${myStats.level} · ${myStats.level_title}`,
        category: input.category,
        title: input.title.trim(),
        body: input.body.trim(),
        createdAtLabel: 'Just now',
        timestampMs: Date.now(),
        isPinned: false,
        likes: 0,
        likedByMe: false,
        attachment: input.attachment && input.attachment.type !== 'none' ? input.attachment : undefined,
        comments: [],
      };
      setPosts((prev) => [optimistic, ...prev]);

      try {
        const attFields = buildAttachmentMetadata(input.attachment);
        const res = await createCohortPost(
          {
            title: input.title.trim(),
            body: input.body.trim(),
            category: input.category,
            ...attFields,
          },
          { orgId: cohortKey }
        );
        setPosts((prev) => prev.map((p) => (p.id === tempId ? res.post : p)));
        return res.post;
      } catch (err: any) {
        toast.error(err?.message || 'Unable to publish post.');
        setPosts((prev) => prev.filter((p) => p.id !== tempId));
        return null;
      }
    },
    [cohortKey, myDisplayName, myInitials, myRole, myStats.level, myStats.level_title, normalizedEmail]
  );

  const deletePost = useCallback(async (postId: string) => {
    const snapshot = posts;
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    try {
      await deleteCohortPost(postId, { orgId: cohortKey });
      toast.success('Post deleted.');
    } catch (err: any) {
      setPosts(snapshot);
      toast.error(err?.message || 'Unable to delete post.');
    }
  }, [cohortKey, posts]);

  const togglePinPost = useCallback(async (postId: string) => {
    try {
      const res = await togglePinCohortPost(postId, undefined, { orgId: cohortKey });
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, isPinned: res.is_pinned } : p))
      );
      toast.success(res.is_pinned ? 'Post pinned.' : 'Post unpinned.');
    } catch (err: any) {
      toast.error(err?.message || 'Unable to update pin state.');
    }
  }, [cohortKey]);

  const togglePrepTask = useCallback(async (taskId: string) => {
    if (!liveSession) return;
    setLiveSession((prev) =>
      prev
        ? {
            ...prev,
            prepTasks: prev.prepTasks.map((t) =>
              t.id === taskId ? { ...t, completed: !t.completed } : t
            ),
          }
        : null
    );
    try {
      const res = await rsvpCohortEvent(
        liveSession.id,
        { toggle_prep_id: taskId },
        { orgId: cohortKey }
      );
      setEvents((prev) =>
        prev.map((ev) =>
          ev.id === liveSession.id
            ? {
                ...ev,
                prep_checklist: ev.prep_checklist?.map((t) => ({
                  ...t,
                  completed: res.prep_completed_ids.includes(t.id),
                })),
              }
            : ev
        )
      );
    } catch (err: any) {
      toast.error(err?.message || 'Unable to save prep checklist.');
    }
  }, [cohortKey, liveSession]);

  const toggleSessionReminder = useCallback(async () => {
    if (!liveSession) return;
    setLiveSession((prev) => (prev ? { ...prev, reminderSet: !prev.reminderSet } : null));
    try {
      const res = await rsvpCohortEvent(
        liveSession.id,
        { toggle_reminder: true },
        { orgId: cohortKey }
      );
      setEvents((prev) =>
        prev.map((ev) =>
          ev.id === liveSession.id ? { ...ev, reminderSet: res.reminder_set } : ev
        )
      );
    } catch (err: any) {
      toast.error(err?.message || 'Unable to update reminder.');
    }
  }, [cohortKey, liveSession]);

  const toggleLessonComplete = useCallback(async (courseId: string, lessonId: string) => {
    setCourses((prev) =>
      prev.map((course) => {
        if (course.id !== courseId) return course;
        return {
          ...course,
          modules: course.modules.map((mod) => ({
            ...mod,
            lessons: mod.lessons.map((les) =>
              les.id === lessonId ? { ...les, completed: !les.completed } : les
            ),
          })),
        };
      })
    );
    try {
      const res = await toggleCohortLessonComplete(lessonId, { orgId: cohortKey });
      setCourses((prev) =>
        prev.map((course) => {
          if (course.id !== courseId) return course;
          return {
            ...course,
            modules: course.modules.map((mod) => ({
              ...mod,
              lessons: mod.lessons.map((les) =>
                les.id === lessonId ? { ...les, completed: res.completed } : les
              ),
            })),
          };
        })
      );
    } catch (err: any) {
      toast.error(err?.message || 'Unable to save lesson progress.');
      loadBootstrap();
    }
  }, [cohortKey, loadBootstrap]);

  const toggleEventRsvp = useCallback(async (eventId: string) => {
    setEvents((prev) =>
      prev.map((ev) => (ev.id === eventId ? { ...ev, rsvped: !ev.rsvped } : ev))
    );
    try {
      const res = await rsvpCohortEvent(eventId, { toggle_rsvp: true }, { orgId: cohortKey });
      setEvents((prev) =>
        prev.map((ev) => (ev.id === eventId ? { ...ev, rsvped: res.rsvped } : ev))
      );
    } catch (err: any) {
      toast.error(err?.message || 'Unable to update RSVP.');
    }
  }, [cohortKey]);

  const toggleEventReminder = useCallback(async (eventId: string) => {
    setEvents((prev) =>
      prev.map((ev) =>
        ev.id === eventId ? { ...ev, reminderSet: !ev.reminderSet } : ev
      )
    );
    try {
      const res = await rsvpCohortEvent(eventId, { toggle_reminder: true }, { orgId: cohortKey });
      setEvents((prev) =>
        prev.map((ev) =>
          ev.id === eventId ? { ...ev, reminderSet: res.reminder_set } : ev
        )
      );
    } catch (err: any) {
      toast.error(err?.message || 'Unable to update reminder.');
    }
  }, [cohortKey]);

  const toggleEventPrepTask = useCallback(async (eventId: string, prepId: string) => {
    setEvents((prev) =>
      prev.map((ev) =>
        ev.id === eventId
          ? {
              ...ev,
              prep_checklist: ev.prep_checklist?.map((t) =>
                t.id === prepId ? { ...t, completed: !t.completed } : t
              ),
            }
          : ev
      )
    );
    try {
      const res = await rsvpCohortEvent(eventId, { toggle_prep_id: prepId }, { orgId: cohortKey });
      setEvents((prev) =>
        prev.map((ev) =>
          ev.id === eventId
            ? {
                ...ev,
                prep_checklist: ev.prep_checklist?.map((t) => ({
                  ...t,
                  completed: res.prep_completed_ids.includes(t.id),
                })),
              }
            : ev
        )
      );
      if (liveSession && liveSession.id === eventId) {
        setLiveSession((prev) =>
          prev
            ? {
                ...prev,
                prepTasks: prev.prepTasks.map((t) => ({
                  ...t,
                  completed: res.prep_completed_ids.includes(t.id),
                })),
              }
            : null
        );
      }
    } catch (err: any) {
      toast.error(err?.message || 'Unable to update prep item.');
    }
  }, [cohortKey, liveSession]);

  const openOrCreateThreadForMember = useCallback((member: CohortMember) => {
    const emailKey = (member.email || member.id).toLowerCase();
    const targetId = `dm-${emailKey}`;
    setThreads((prev) => {
      const existing = prev.find(
        (t) => t.id === targetId || (member.email && t.participantEmail?.toLowerCase() === emailKey)
      );
      if (existing) {
        return prev.map((t) =>
          t.id === existing.id ? { ...t, unreadCount: 0 } : t
        );
      }
      const created: CohortDirectThread = {
        id: targetId,
        participantId: member.id,
        participantUserId: member.user_id,
        participantEmail: member.email,
        participantName: member.name.replace(/\s+\(You\)$/, ''),
        participantInitials: member.initials,
        participantRole: member.role,
        participantSubtitle:
          member.role === 'instructor' || member.role === 'admin'
            ? member.bandLabel
            : `Level ${member.level} · ${member.bandLabel}`,
        isOnline: member.isOnline,
        unreadCount: 0,
        messages: [],
      };
      return [created, ...prev];
    });
    if (member.email) {
      getCohortMessages(member.email, { orgId: cohortKey }).catch(() => {});
    }
    return targetId;
  }, [cohortKey]);

  const markThreadRead = useCallback((threadId: string) => {
    const target = threads.find((t) => t.id === threadId);
    setThreads((prev) =>
      prev.map((t) => (t.id === threadId ? { ...t, unreadCount: 0 } : t))
    );
    if (target?.participantEmail && target.unreadCount > 0) {
      getCohortMessages(target.participantEmail, { orgId: cohortKey }).catch(() => {});
    }
  }, [cohortKey, threads]);

  const sendDirectMessage = useCallback(
    async (threadId: string, body: string) => {
      const clean = body.trim();
      if (!clean) return;
      const targetThread = threads.find((t) => t.id === threadId);
      const recipEmail = targetThread?.participantEmail;
      if (!recipEmail) {
        toast.error('Recipient email unavailable for this member.');
        return;
      }

      const tempId = `dm-temp-${Date.now()}`;
      setThreads((prev) =>
        prev.map((t) =>
          t.id === threadId
            ? {
                ...t,
                unreadCount: 0,
                messages: [
                  ...t.messages,
                  {
                    id: tempId,
                    senderId: 'me',
                    senderName: myDisplayName,
                    senderInitials: myInitials,
                    isMe: true,
                    body: clean,
                    timestampLabel: 'Just now',
                  },
                ],
              }
            : t
        )
      );

      try {
        const res = await sendCohortMessage(
          {
            recipient_email: recipEmail,
            recipient_id: targetThread?.participantUserId,
            body: clean,
          },
          { orgId: cohortKey }
        );
        setThreads((prev) =>
          prev.map((t) =>
            t.id === threadId
              ? {
                  ...t,
                  messages: t.messages.map((m) => (m.id === tempId ? res.message : m)),
                }
              : t
          )
        );
      } catch (err: any) {
        toast.error(err?.message || 'Unable to send direct message.');
        setThreads((prev) =>
          prev.map((t) =>
            t.id === threadId
              ? { ...t, messages: t.messages.filter((m) => m.id !== tempId) }
              : t
          )
        );
      }
    },
    [cohortKey, myDisplayName, myInitials, threads]
  );

  const loadLeaderboardScope = useCallback(
    async (scope: 'batch' | 'institute') => {
      if (!isEnterprise || !cohortKey || cohortKey === 'personal') return null;
      return getCohortLeaderboards(scope, { orgId: cohortKey });
    },
    [cohortKey, isEnterprise]
  );

  const unreadMessagesCount = useMemo(
    () => threads.reduce((acc, t) => acc + t.unreadCount, 0),
    [threads]
  );

  const summaryStats = useMemo(() => {
    const allLessons = courses.flatMap((c) => c.modules.flatMap((m) => m.lessons));
    const doneLessons = allLessons.filter((l) => l.completed).length;
    const totalLessons = allLessons.length;
    return {
      ...serverStats,
      tasksDone: totalLessons > 0 ? doneLessons : serverStats.tasksDone,
      tasksTotal: totalLessons > 0 ? totalLessons : serverStats.tasksTotal,
      weeklyGoalPercent:
        totalLessons > 0
          ? Math.round((doneLessons / Math.max(1, totalLessons)) * 100)
          : serverStats.weeklyGoalPercent,
    };
  }, [courses, serverStats]);

  const monogram = useMemo(() => {
    const words = cohortName.trim().split(/\s+/).filter(Boolean);
    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
    return cohortName.slice(0, 2).toUpperCase() || 'CC';
  }, [cohortName]);

  return {
    loading,
    error,
    reload: loadBootstrap,
    myDisplayName,
    myInitials,
    myRole,
    myStats,
    levels,
    monogram,
    posts,
    liveSession,
    courses,
    events,
    members,
    threads,
    unreadMessagesCount,
    summaryStats,
    togglePostLike,
    votePoll,
    addComment,
    createPost,
    deletePost,
    togglePinPost,
    togglePrepTask,
    toggleSessionReminder,
    toggleLessonComplete,
    toggleEventRsvp,
    toggleEventReminder,
    toggleEventPrepTask,
    openOrCreateThreadForMember,
    markThreadRead,
    sendDirectMessage,
    loadLeaderboardScope,
  };
}
