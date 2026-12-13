import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    BookOpen,
    Headphones,
    PenTool,
    Mic,
    Search,
    ChevronRight,
    Clock,
    History,
    X,
    Play,
    ArrowLeft,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import {
    STUDY_SPRING,
    STUDY_TAB_SPRING,
    StudyAmbientField,
    StudyGlassCard,
    StudySquircle,
    type StudySquircleTone,
} from './shared/StudyGlassPrimitives';
import IELTSReadingExam from './enterprise/ielts/IELTSReadingExam';
import IELTSListeningExam from './enterprise/ielts/IELTSListeningExam';
import IELTSWritingExam from './enterprise/ielts/IELTSWritingExam';
import SpeakingExamWorkspace from './mock-tests/speaking/SpeakingExamWorkspace';
import PartPracticeHistoryMatrix from './enterprise/part-practice/PartPracticeHistoryMatrix';
import { WritingEvaluationCanvas } from './enterprise/writing/WritingEvaluationCanvas';
import { IELTSAnalysisView } from './enterprise/ielts/IELTSAnalysisView';
import { ListeningAnalysisModal } from './enterprise/ielts/ListeningAnalysisModal';
import { SpeakingEvaluationCanvas } from './enterprise/speaking/SpeakingEvaluationCanvas';
import { getSnippetQuestionsForExam } from './enterprise/ielts/data/cambridgeQuestionSnippets';
import { CAMBRIDGE_9_TEST_2_QUESTIONS } from './enterprise/ielts/data/cambridge9Test2Data';
import {
    adaptWritingPartPractice,
    adaptReadingPartPractice,
    adaptListeningPartPractice,
    adaptSpeakingPartPractice,
} from '@/services/part-practice/partPracticeCanvasAdapter';
import {
    PART_PRACTICE_UPDATED_EVENT,
    type PartPracticeAttempt,
    setActivePartPracticeContext,
} from '@/services/part-practice/partPracticeHistoryService';

/* ─── Types ─── */
type PracticeTab = 'parts' | 'question_types';
type ExamModeType = 'academic' | 'general';
type SkillType = 'reading' | 'listening' | 'writing' | 'speaking';

interface PracticeItem {
    skill: SkillType;
    bookId: string;
    testIndex: number;
    partIndex: number;
    title: string;
    bookNumber?: number;
    category?: 'academic' | 'general';
    sourceType?: 'cambridge' | 'mock_series';
}

interface QuestionTypeDrill {
    id: string;
    skill: 'reading' | 'listening' | 'writing';
    title: string;
    drillsCount: number;
    questionsCount: number;
    description: string;
}

interface ResolvedDrillTarget {
    bookNumber: number;
    testNumber: number;
    practicePart: number;
    sourceType: 'cambridge' | 'mock_series';
    category: 'academic' | 'general';
    examTitle: string;
    questionType: string;
    questionCount: number;
    source: 'supabase' | 'local';
}

interface ActiveQuestionTypeExam {
    skill: 'reading' | 'listening' | 'writing';
    drillId: string;
    title: string;
    drillName: string;
    questionTypeFilter: string;
    bookNumber: number;
    testNumber: number;
    practicePart: number;
    sourceType: 'cambridge' | 'mock_series';
    category: 'academic' | 'general';
    matchedTargets?: ResolvedDrillTarget[];
    activeTargetIndex?: number;
}

interface BookTest {
    bookId: string;
    bookNumber: number | string;
    bookTitle: string;
    category: 'cambridge' | 'mock_series';
    tests: { testIndex: number; label: string }[];
}

interface PartPracticeHubProps {
    userEmail?: string;
}

/* ─── Skill Config ─── */
const SKILL_CONFIG: Record<SkillType, { label: string; subtitle: string; color: string; borderActive: string; bgActive: string; iconBg: string; iconColor: string; parts: number; partLabel: string }> = {
    reading: { label: 'Reading', subtitle: '20 min / part', color: 'blue', borderActive: 'border-blue-500/80', bgActive: 'bg-[#141519]', iconBg: 'bg-blue-950/60', iconColor: 'text-blue-400', parts: 3, partLabel: 'Passage' },
    listening: { label: 'Listening', subtitle: '10 min / part', color: 'emerald', borderActive: 'border-emerald-500/80', bgActive: 'bg-[#141519]', iconBg: 'bg-emerald-950/60', iconColor: 'text-emerald-400', parts: 4, partLabel: 'Section' },
    writing: { label: 'Writing', subtitle: '30 min / part', color: 'amber', borderActive: 'border-amber-500/80', bgActive: 'bg-[#141519]', iconBg: 'bg-amber-950/60', iconColor: 'text-amber-400', parts: 2, partLabel: 'Task' },
    speaking: { label: 'Speaking', subtitle: '~8 min / part', color: 'purple', borderActive: 'border-purple-500/80', bgActive: 'bg-[#141519]', iconBg: 'bg-purple-950/60', iconColor: 'text-purple-400', parts: 3, partLabel: 'Part' },
};

const SKILL_INFO_BANNER: Record<SkillType, { text: string; tag: string; borderColor: string; bgColor: string; textColor: string }> = {
    reading: { text: 'Practice individual reading passages and sharpen comprehension skills', tag: '~20 min per part', borderColor: 'border-blue-500/20', bgColor: 'bg-blue-950/20', textColor: 'text-blue-300' },
    listening: { text: 'Tackle single listening sections with audio playback and auto-scoring', tag: '~10 min per part', borderColor: 'border-emerald-500/20', bgColor: 'bg-emerald-950/20', textColor: 'text-emerald-300' },
    writing: { text: 'Practice Task 1 or Task 2 independently with AI-powered grading', tag: '~30 min per part', borderColor: 'border-amber-500/20', bgColor: 'bg-amber-950/20', textColor: 'text-amber-300' },
    speaking: { text: 'Record and get AI feedback on any individual speaking part', tag: '~8 min per part', borderColor: 'border-purple-500/20', bgColor: 'bg-purple-950/20', textColor: 'text-purple-300' },
};

/* ─── Reading passage titles ─── */
const READING_PASSAGE_TITLES = [
    'The life and work of Marie Curie',
    'The Physics of Traffic Behavior',
    'Plain English',
];

const LISTENING_SECTION_TITLES = [
    'Section 1 — Social conversation',
    'Section 2 — Monologue',
    'Section 3 — Academic discussion',
    'Section 4 — Academic lecture',
];

const WRITING_TASK_TITLES = [
    'Task 1 — Report / Chart',
    'Task 2 — Essay',
];

const SPEAKING_PART_TITLES = [
    'Part 1 — Introduction & Interview',
    'Part 2 — Long Turn (Cue Card)',
    'Part 3 — Two-way Discussion',
];

/* ─── Question Type Drills ─── */
const READING_DRILLS: QuestionTypeDrill[] = [
    { id: 'r-tfng', skill: 'reading', title: 'True / False / Not Given', drillsCount: 12, questionsCount: 60, description: 'Read the statement and decide if it is True, False, or Not Given based on the passage.' },
    { id: 'r-heading', skill: 'reading', title: 'Matching Headings', drillsCount: 8, questionsCount: 32, description: 'Match the correct heading to each paragraph or section of the passage.' },
    { id: 'r-mcq', skill: 'reading', title: 'Multiple Choice', drillsCount: 10, questionsCount: 40, description: 'Select the correct answer from the given options for each question.' },
    { id: 'r-mcq-multi', skill: 'reading', title: 'Multiple Choice (Multiple Answers)', drillsCount: 6, questionsCount: 18, description: 'Select two or more correct answers from the list of options.' },
    { id: 'r-sentence', skill: 'reading', title: 'Sentence Completion', drillsCount: 9, questionsCount: 45, description: 'Complete the sentences using words from the reading passage.' },
    { id: 'r-summary', skill: 'reading', title: 'Summary Completion', drillsCount: 8, questionsCount: 40, description: 'Fill in the gaps in a summary using words from the passage.' },
    { id: 'r-note', skill: 'reading', title: 'Note Completion', drillsCount: 5, questionsCount: 20, description: 'Complete the notes with information from the reading passage.' },
    { id: 'r-table', skill: 'reading', title: 'Table Completion', drillsCount: 5, questionsCount: 25, description: 'Fill in the table cells using information from the passage.' },
    { id: 'r-flow', skill: 'reading', title: 'Flow Chart Completion', drillsCount: 4, questionsCount: 16, description: 'Complete the flow chart using details from the reading passage.' },
    { id: 'r-diagram', skill: 'reading', title: 'Diagram Label Completion', drillsCount: 4, questionsCount: 16, description: 'Label the diagram using information from the passage.' },
    { id: 'r-match-feat', skill: 'reading', title: 'Matching Features', drillsCount: 6, questionsCount: 30, description: 'Match descriptions or features to the correct items in the passage.' },
    { id: 'r-match-info', skill: 'reading', title: 'Matching Information', drillsCount: 5, questionsCount: 25, description: 'Identify which paragraph contains the given information.' },
    { id: 'r-match-endings', skill: 'reading', title: 'Matching Sentence Endings', drillsCount: 5, questionsCount: 25, description: 'Complete sentence endings using the correct options from the passage.' },
    { id: 'r-short', skill: 'reading', title: 'Short-Answer Questions', drillsCount: 6, questionsCount: 18, description: 'Answer questions using words directly from the passage.' },
    { id: 'r-yesno', skill: 'reading', title: 'Yes / No / Not Given', drillsCount: 7, questionsCount: 35, description: 'Determine if the writer agrees, disagrees, or does not mention each statement.' },
];

const LISTEN_DRILLS: QuestionTypeDrill[] = [
    { id: 'l-form', skill: 'listening', title: 'Form Completion', drillsCount: 10, questionsCount: 50, description: 'Complete the form using words from the audio recording.' },
    { id: 'l-note', skill: 'listening', title: 'Note Completion', drillsCount: 8, questionsCount: 40, description: 'Fill in the notes with details from the listening audio.' },
    { id: 'l-table', skill: 'listening', title: 'Table Completion', drillsCount: 6, questionsCount: 30, description: 'Complete the table cells using information from the audio.' },
    { id: 'l-flow', skill: 'listening', title: 'Flow-Chart Completion', drillsCount: 5, questionsCount: 20, description: 'Complete the flow chart using details from the listening audio.' },
    { id: 'l-summary', skill: 'listening', title: 'Summary Completion', drillsCount: 6, questionsCount: 30, description: 'Fill in the gaps in a summary using words from the audio.' },
    { id: 'l-sentence', skill: 'listening', title: 'Sentence Completion', drillsCount: 7, questionsCount: 35, description: 'Complete the sentences using words from the listening audio.' },
    { id: 'l-mcq', skill: 'listening', title: 'Multiple Choice', drillsCount: 8, questionsCount: 40, description: 'Select the correct answer from the given options.' },
    { id: 'l-mcq-multi', skill: 'listening', title: 'Multiple Choice (Multiple Answers)', drillsCount: 5, questionsCount: 15, description: 'Select two or more correct answers from the options.' },
    { id: 'l-match', skill: 'listening', title: 'Matching Features', drillsCount: 6, questionsCount: 30, description: 'Match items from the audio to the correct descriptions.' },
    { id: 'l-map', skill: 'listening', title: 'Plan, Map or Diagram Labelling', drillsCount: 4, questionsCount: 20, description: 'Label the plan, map or diagram using details from the audio.' },
    { id: 'l-short', skill: 'listening', title: 'Short-Answer Questions', drillsCount: 5, questionsCount: 15, description: 'Answer questions using words from the listening audio.' },
];

const WRITING_DRILLS: QuestionTypeDrill[] = [
    { id: 'w-academic-report', skill: 'writing', title: 'Academic Report', drillsCount: 8, questionsCount: 8, description: 'Summarise visual information by selecting and reporting the main features.' },
    { id: 'w-bar', skill: 'writing', title: 'Bar Chart', drillsCount: 6, questionsCount: 6, description: 'Describe the data shown in the bar chart and make comparisons.' },
    { id: 'w-line', skill: 'writing', title: 'Line Graph', drillsCount: 5, questionsCount: 5, description: 'Describe trends and changes shown in the line graph.' },
    { id: 'w-pie', skill: 'writing', title: 'Pie Chart', drillsCount: 4, questionsCount: 4, description: 'Describe the proportions shown in the pie chart.' },
    { id: 'w-table-writing', skill: 'writing', title: 'Table', drillsCount: 4, questionsCount: 4, description: 'Describe and compare the data presented in the table.' },
    { id: 'w-map', skill: 'writing', title: 'Map', drillsCount: 3, questionsCount: 3, description: 'Describe changes to a location shown in maps.' },
    { id: 'w-process', skill: 'writing', title: 'Process Diagram', drillsCount: 3, questionsCount: 3, description: 'Describe the stages of a process shown in the diagram.' },
    { id: 'w-multiple-visual', skill: 'writing', title: 'Multiple Visuals', drillsCount: 4, questionsCount: 4, description: 'Describe and compare data from multiple charts or graphs.' },
    { id: 'w-opinion', skill: 'writing', title: 'Opinion Essay', drillsCount: 8, questionsCount: 8, description: 'Write an essay giving your opinion on a statement or argument.' },
    { id: 'w-discussion', skill: 'writing', title: 'Discussion Essay', drillsCount: 7, questionsCount: 7, description: 'Discuss both sides and give your own opinion.' },
    { id: 'w-advantages', skill: 'writing', title: 'Advantages / Disadvantages Essay', drillsCount: 5, questionsCount: 5, description: 'Discuss the advantages and disadvantages of a topic.' },
    { id: 'w-problem-solution', skill: 'writing', title: 'Problem / Solution Essay', drillsCount: 5, questionsCount: 5, description: 'Identify problems and suggest solutions.' },
    { id: 'w-two-part', skill: 'writing', title: 'Two-Part Question Essay', drillsCount: 5, questionsCount: 5, description: 'Answer two related questions in a discursive essay.' },
    { id: 'w-essay', skill: 'writing', title: 'Essay (General)', drillsCount: 6, questionsCount: 6, description: 'Write a general essay on the given topic.' },
];

/* ─── Book Data Generators ─── */
function buildAcademicBooks(): BookTest[] {
    const books: BookTest[] = [];
    // Cambridge 7-21
    for (let i = 7; i <= 21; i++) {
        const testCount = i === 15 ? 3 : 4;
        books.push({
            bookId: `cambridge-${i}-ac`,
            bookNumber: i,
            bookTitle: `Cambridge IELTS ${i}`,
            category: 'cambridge',
            tests: Array.from({ length: testCount }, (_, t) => ({ testIndex: t, label: `Test ${t + 1}` })),
        });
    }
    // Mock Series 1-4
    for (let i = 1; i <= 4; i++) {
        books.push({
            bookId: `mock-series-${i}`,
            bookNumber: i,
            bookTitle: `IELTSly Mock Series ${i}`,
            category: 'mock_series',
            tests: Array.from({ length: 4 }, (_, t) => ({ testIndex: t, label: `Test ${t + 1}` })),
        });
    }
    return books;
}

function buildGTBooks(): BookTest[] {
    const books: BookTest[] = [];
    const testCounts: Record<number, number> = { 7: 2, 8: 2, 9: 2, 10: 2, 15: 3 };
    for (let i = 7; i <= 19; i++) {
        const testCount = testCounts[i] ?? 4;
        books.push({
            bookId: `cambridge-${i}-gt`,
            bookNumber: i,
            bookTitle: `Cambridge IELTS ${i}`,
            category: 'cambridge',
            tests: Array.from({ length: testCount }, (_, t) => ({ testIndex: t, label: `Test ${t + 1}` })),
        });
    }
    return books;
}

const ACADEMIC_BOOKS = buildAcademicBooks();
const GT_BOOKS = buildGTBooks();

/* ─── Live Question-Type Catalog Helpers ─── */
function matchReadingDrillIds(rawType: string, instructions: string = ''): string[] {
    const qt = (rawType || '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    const isMulti = /\b(?:choose|select|pick)\s+(?:two|three|2|3)|more than one\b/i.test(instructions);
    const ids: string[] = [];
    if (qt === 'TRUE_FALSE_NOT_GIVEN' || qt === 'TRUE_FALSE' || qt === 'TFNG') ids.push('r-tfng');
    if (qt === 'YES_NO_NOT_GIVEN' || qt === 'YES_NO' || qt === 'YNNG') ids.push('r-yesno');
    if (qt === 'MATCHING_HEADINGS' || qt === 'MATCHING_HEADING') ids.push('r-heading');
    if (qt === 'MULTIPLE_CHOICE_MULTI' || qt === 'MULTIPLE_ANSWERS' || (qt === 'MULTIPLE_CHOICE' && isMulti)) {
        ids.push('r-mcq-multi');
    } else if (qt === 'MULTIPLE_CHOICE' || qt === 'MCQ') {
        ids.push('r-mcq');
    }
    if (qt === 'SENTENCE_COMPLETION') ids.push('r-sentence');
    if (qt.startsWith('SUMMARY_COMPLETION')) ids.push('r-summary');
    if (qt === 'NOTE_COMPLETION') ids.push('r-note');
    if (qt === 'TABLE_COMPLETION') ids.push('r-table');
    if (qt === 'FLOW_CHART_COMPLETION' || qt === 'FLOW_CHART') ids.push('r-flow');
    if (qt === 'DIAGRAM_COMPLETION' || qt === 'DIAGRAM_LABELLING' || qt === 'DIAGRAM_LABEL_COMPLETION') ids.push('r-diagram');
    if (qt === 'MATCHING_FEATURES' || qt === 'MATCHING_FEATURES_TABULAR') ids.push('r-match-feat');
    if (qt === 'MATCHING_INFO' || qt === 'MATCHING_INFORMATION') ids.push('r-match-info');
    if (qt === 'MATCHING_ENDINGS' || qt === 'MATCHING_SENTENCE_ENDINGS') ids.push('r-match-endings');
    if (qt === 'SHORT_ANSWER' || qt === 'SHORT_ANSWER_QUESTIONS') ids.push('r-short');
    return ids;
}

function matchListeningDrillIds(rawType: string, instructions: string = ''): string[] {
    const qt = (rawType || '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    const isMulti = /\b(?:choose|select|pick)\s+(?:two|three|2|3)|more than one\b/i.test(instructions);
    const ids: string[] = [];
    if (qt === 'FORM_COMPLETION') ids.push('l-form');
    if (qt === 'NOTE_COMPLETION') ids.push('l-note');
    if (qt === 'TABLE_COMPLETION') ids.push('l-table');
    if (qt === 'FLOW_CHART_COMPLETION' || qt === 'FLOW_CHART') ids.push('l-flow');
    if (qt.startsWith('SUMMARY_COMPLETION')) ids.push('l-summary');
    if (qt === 'SENTENCE_COMPLETION') ids.push('l-sentence');
    if (qt === 'MULTIPLE_CHOICE_MULTI' || qt === 'MULTIPLE_ANSWERS' || (qt === 'MULTIPLE_CHOICE' && isMulti)) {
        ids.push('l-mcq-multi');
    } else if (qt === 'MULTIPLE_CHOICE' || qt === 'MCQ') {
        ids.push('l-mcq');
    }
    if (qt === 'MATCHING_FEATURES' || qt === 'MATCHING_FEATURES_TABULAR' || qt === 'MATCHING') ids.push('l-match');
    if (qt === 'DIAGRAM_LABELLING' || qt === 'MAP_LABELLING' || qt === 'DIAGRAM_COMPLETION') ids.push('l-map');
    if (qt === 'SHORT_ANSWER' || qt === 'SHORT_ANSWER_QUESTIONS') ids.push('l-short');
    return ids;
}

function matchWritingDrillIds(taskType: string, moduleType: string, promptText: string): string[] {
    const ids: string[] = [];
    const p = promptText || '';
    if (taskType === 'task_1' && moduleType === 'academic') {
        ids.push('w-academic-report');
        if (/\b(bar chart|columns below)\b/i.test(p) || (/\bchart below\b/i.test(p) && !/pie|line|map|plan|table|diagram|process/i.test(p))) {
            ids.push('w-bar');
        }
        if (/\b(line graph|graph below)\b/i.test(p)) ids.push('w-line');
        if (/\b(pie charts?|the pie)\b/i.test(p)) ids.push('w-pie');
        if (/\b(tables? below|the tables?\s+(?:show|give|illustrate))\b/i.test(p)) ids.push('w-table-writing');
        if (/\b(maps?|plans?|layout)\b/i.test(p)) ids.push('w-map');
        if (/\b(process|diagrams?|life cycle)\b/i.test(p)) ids.push('w-process');
        if (/(two charts|two pie charts|charts below|pie chart.*table|chart.*table|second chart|the table shows)/i.test(p)) {
            ids.push('w-multiple-visual');
        }
    } else if (taskType === 'task_2') {
        ids.push('w-essay');
        if (/(agree or disagree|which view|positive or a negative|to what extent)/i.test(p)) ids.push('w-opinion');
        if (/discuss both/i.test(p)) ids.push('w-discussion');
        if (/(advantages|disadvantages)/i.test(p)) ids.push('w-advantages');
        if (/(why is this|causes|problems|solutions|measures|solve)/i.test(p)) ids.push('w-problem-solution');
        if ((p.match(/\?/g) || []).length >= 2) ids.push('w-two-part');
    }
    return ids;
}

const DRILL_CANONICAL_TYPE: Record<string, string> = {
    'r-tfng': 'TRUE_FALSE_NOT_GIVEN',
    'r-heading': 'MATCHING_HEADINGS',
    'r-mcq': 'MULTIPLE_CHOICE',
    'r-mcq-multi': 'MULTIPLE_CHOICE_MULTI',
    'r-sentence': 'SENTENCE_COMPLETION',
    'r-summary': 'SUMMARY_COMPLETION',
    'r-note': 'NOTE_COMPLETION',
    'r-table': 'TABLE_COMPLETION',
    'r-flow': 'FLOW_CHART_COMPLETION',
    'r-diagram': 'DIAGRAM_COMPLETION',
    'r-match-feat': 'MATCHING_FEATURES',
    'r-match-info': 'MATCHING_INFO',
    'r-match-endings': 'MATCHING_ENDINGS',
    'r-short': 'SHORT_ANSWER',
    'r-yesno': 'YES_NO_NOT_GIVEN',
    'l-form': 'FORM_COMPLETION',
    'l-note': 'NOTE_COMPLETION',
    'l-table': 'TABLE_COMPLETION',
    'l-flow': 'FLOW_CHART_COMPLETION',
    'l-summary': 'SUMMARY_COMPLETION',
    'l-sentence': 'SENTENCE_COMPLETION',
    'l-mcq': 'MULTIPLE_CHOICE',
    'l-mcq-multi': 'MULTIPLE_CHOICE_MULTI',
    'l-match': 'MATCHING_FEATURES',
    'l-map': 'MAP_LABELLING',
    'l-short': 'SHORT_ANSWER',
    'w-academic-report': 'ACADEMIC_REPORT',
    'w-bar': 'BAR_CHART',
    'w-line': 'LINE_GRAPH',
    'w-pie': 'PIE_CHART',
    'w-table-writing': 'TABLE',
    'w-map': 'MAP',
    'w-process': 'PROCESS_DIAGRAM',
    'w-multiple-visual': 'MULTIPLE_VISUALS',
    'w-opinion': 'OPINION_ESSAY',
    'w-discussion': 'DISCUSSION_ESSAY',
    'w-advantages': 'ADVANTAGES_DISADVANTAGES',
    'w-problem-solution': 'PROBLEM_SOLUTION',
    'w-two-part': 'TWO_PART_QUESTION',
    'w-essay': 'ESSAY',
};

function parseExamMetaFromRow(row: { id?: string; title?: string; test_number?: number }, sectionTotalQ?: number) {
    const id = String(row.id || '');
    const title = String(row.title || '');
    const lower = title.toLowerCase();
    const isListening = lower.includes('listening') || (typeof sectionTotalQ === 'number' && sectionTotalQ > 0 && sectionTotalQ <= 10);
    const isGeneral = lower.includes('general') || id.startsWith('6774');

    const bookMatch = title.match(/Cambridge\s+(\d+)/i);
    let bookNumber = bookMatch ? parseInt(bookMatch[1], 10) : 0;
    if (!bookNumber && id.startsWith('6774')) {
        bookNumber = parseInt(id.slice(4, 6), 10) || 0;
    } else if (!bookNumber && id.startsWith('c')) {
        const prefixNum = parseInt(id.slice(1, 3), 10);
        if (prefixNum >= 7 && prefixNum <= 21) bookNumber = prefixNum;
        else bookNumber = parseInt(id.slice(1, 2), 10) || 0;
    }

    const testMatch = title.match(/Test\s+(\d+)/i);
    let testNumber = testMatch ? parseInt(testMatch[1], 10) : 0;
    if (!testNumber && row.test_number && row.test_number >= 1 && row.test_number <= 4) {
        testNumber = Number(row.test_number);
    }
    if (!testNumber && id.length >= 12) {
        const tailNum = parseInt(id.slice(-4), 10);
        if (tailNum >= 1 && tailNum <= 4) testNumber = tailNum;
    }

    const resolvedBook = bookNumber || 7;
    const resolvedTest = testNumber || 1;
    const defaultTitle = `Cambridge ${resolvedBook}${isListening ? ' Listening' : isGeneral ? ' (GT)' : ' Academic'} — Test ${resolvedTest}`;
    const formattedTitle = title
        ? (/Test\s+\d+/i.test(title) ? title : `${title} — Test ${resolvedTest}`)
        : defaultTitle;

    return {
        module: (isListening ? 'listening' : 'reading') as 'reading' | 'listening',
        category: (isGeneral ? 'general' : 'academic') as 'academic' | 'general',
        bookNumber: resolvedBook,
        testNumber: resolvedTest,
        examTitle: formattedTitle,
    };
}

function buildLocalFallbackCatalog(): Record<string, ResolvedDrillTarget[]> {
    const catalog: Record<string, ResolvedDrillTarget[]> = {};
    const addTarget = (drillId: string, target: ResolvedDrillTarget) => {
        if (!catalog[drillId]) catalog[drillId] = [];
        const key = `${target.sourceType}-${target.category}-${target.bookNumber}-${target.testNumber}-${target.practicePart}`;
        const existing = catalog[drillId].find(
            (t) => `${t.sourceType}-${t.category}-${t.bookNumber}-${t.testNumber}-${t.practicePart}` === key
        );
        if (existing) {
            existing.questionCount += target.questionCount;
        } else {
            catalog[drillId].push({ ...target });
        }
    };

    // 1. Cambridge 7 Academic Reading (Tests 1-4 static schemas)
    const c7StaticGroups: Array<[number, number, string, number]> = [
        [1, 1, 'MATCHING_INFO', 5], [1, 1, 'SUMMARY_COMPLETION', 4], [1, 1, 'SENTENCE_COMPLETION', 4],
        [1, 2, 'MATCHING_HEADINGS', 7], [1, 2, 'YES_NO_NOT_GIVEN', 6],
        [1, 3, 'MULTIPLE_CHOICE', 4], [1, 3, 'TRUE_FALSE_NOT_GIVEN', 6], [1, 3, 'SUMMARY_COMPLETION', 4],
        [2, 1, 'YES_NO_NOT_GIVEN', 4], [2, 1, 'MATCHING_FEATURES', 6], [2, 1, 'MULTIPLE_CHOICE', 3],
        [2, 2, 'MATCHING_INFO', 4], [2, 2, 'YES_NO_NOT_GIVEN', 4], [2, 2, 'SUMMARY_COMPLETION', 5],
        [2, 3, 'MATCHING_HEADINGS', 4], [2, 3, 'YES_NO_NOT_GIVEN', 5], [2, 3, 'MATCHING_ENDINGS', 4], [2, 3, 'MULTIPLE_CHOICE', 1],
        [3, 1, 'TRUE_FALSE_NOT_GIVEN', 6], [3, 1, 'SUMMARY_COMPLETION', 7],
        [3, 2, 'MATCHING_HEADINGS', 6], [3, 2, 'MATCHING_FEATURES', 6], [3, 2, 'MULTIPLE_CHOICE', 1],
        [3, 3, 'TRUE_FALSE_NOT_GIVEN', 7], [3, 3, 'MATCHING_FEATURES', 6], [3, 3, 'MULTIPLE_CHOICE', 1],
        [4, 1, 'TRUE_FALSE_NOT_GIVEN', 7], [4, 1, 'SUMMARY_COMPLETION', 6],
        [4, 2, 'TRUE_FALSE_NOT_GIVEN', 7], [4, 2, 'MATCHING_ENDINGS', 6],
        [4, 3, 'MULTIPLE_CHOICE', 3], [4, 3, 'SUMMARY_COMPLETION', 5], [4, 3, 'MATCHING_FEATURES', 6],
    ];
    c7StaticGroups.forEach(([testNum, partNum, qType, qCount]) => {
        matchReadingDrillIds(qType).forEach((drillId) => {
            addTarget(drillId, {
                bookNumber: 7,
                testNumber: testNum,
                practicePart: partNum,
                sourceType: 'cambridge',
                category: 'academic',
                examTitle: `Cambridge 7 Academic — Test ${testNum}`,
                questionType: qType,
                questionCount: qCount,
                source: 'local',
            });
        });
    });

    // 2. Cambridge 9 Test 2 pregrounded reading fallback
    CAMBRIDGE_9_TEST_2_QUESTIONS.forEach((q) => {
        matchReadingDrillIds(q.question_type, q.instruction).forEach((drillId) => {
            addTarget(drillId, {
                bookNumber: q.book_number,
                testNumber: q.test_number,
                practicePart: q.passage_number,
                sourceType: 'cambridge',
                category: 'academic',
                examTitle: `Cambridge ${q.book_number} Academic — Test ${q.test_number}`,
                questionType: q.question_type,
                questionCount: 1,
                source: 'local',
            });
        });
    });

    // 3. Cambridge 10 Test 1 authentic reading snippets (includes SHORT_ANSWER & TABLE_COMPLETION)
    getSnippetQuestionsForExam(10, 1).forEach((sq: any) => {
        matchReadingDrillIds(sq.section_type, sq.instruction_text).forEach((drillId) => {
            addTarget(drillId, {
                bookNumber: 10,
                testNumber: 1,
                practicePart: Number(sq.part_number) || 1,
                sourceType: 'cambridge',
                category: 'academic',
                examTitle: 'Cambridge 10 Academic — Test 1',
                questionType: sq.section_type,
                questionCount: 1,
                source: 'local',
            });
        });
    });

    // 4. Cambridge 7 Test 1 static listening fallback
    const c7ListeningFallback: Array<[number, string, number]> = [
        [1, 'NOTE_COMPLETION', 10],
        [2, 'MATCHING_FEATURES', 5],
        [2, 'MAP_LABELLING', 5],
        [3, 'MATCHING_FEATURES', 5],
        [3, 'FLOW_CHART_COMPLETION', 5],
        [4, 'MULTIPLE_CHOICE', 2],
        [4, 'TABLE_COMPLETION', 5],
        [4, 'NOTE_COMPLETION', 3],
    ];
    c7ListeningFallback.forEach(([partNum, qType, qCount]) => {
        matchListeningDrillIds(qType).forEach((drillId) => {
            addTarget(drillId, {
                bookNumber: 7,
                testNumber: 1,
                practicePart: partNum,
                sourceType: 'cambridge',
                category: 'academic',
                examTitle: 'Cambridge 7 Listening — Test 1',
                questionType: qType,
                questionCount: qCount,
                source: 'local',
            });
        });
    });

    // 5. Static Writing fallback (Cambridge 18 Test 1 Bar Chart & Task 2 Essay)
    addTarget('w-academic-report', {
        bookNumber: 18, testNumber: 1, practicePart: 1, sourceType: 'cambridge', category: 'academic',
        examTitle: 'Cambridge 18 Academic — Test 1', questionType: 'BAR_CHART', questionCount: 1, source: 'local',
    });
    addTarget('w-bar', {
        bookNumber: 18, testNumber: 1, practicePart: 1, sourceType: 'cambridge', category: 'academic',
        examTitle: 'Cambridge 18 Academic — Test 1', questionType: 'BAR_CHART', questionCount: 1, source: 'local',
    });
    addTarget('w-essay', {
        bookNumber: 18, testNumber: 1, practicePart: 2, sourceType: 'cambridge', category: 'academic',
        examTitle: 'Cambridge 18 Academic — Test 1', questionType: 'ESSAY', questionCount: 1, source: 'local',
    });

    return catalog;
}

/* ─── Main Component ─── */
const PartPracticeHub: React.FC<PartPracticeHubProps> = ({ userEmail }) => {
    const [activeTab, setActiveTab] = useState<PracticeTab>('parts');
    const [examMode, setExamMode] = useState<ExamModeType>('academic');
    const [selectedSkill, setSelectedSkill] = useState<SkillType>('reading');
    const [searchQuery, setSearchQuery] = useState('');
    const [expandedBookId, setExpandedBookId] = useState<string | null>(null);
    const [selectedTest, setSelectedTest] = useState<{ bookId: string; testIndex: number } | null>(null);
    const [showHistory, setShowHistory] = useState<boolean>(false);
    const [activeExam, setActiveExam] = useState<PracticeItem | ActiveQuestionTypeExam | null>(null);
    const [submittedAttempt, setSubmittedAttempt] = useState<PartPracticeAttempt | null>(null);
    const [drillCatalog, setDrillCatalog] = useState<Record<string, ResolvedDrillTarget[]>>(() => buildLocalFallbackCatalog());
    const [isLoadingCatalog, setIsLoadingCatalog] = useState<boolean>(true);
    const [pendingLaunch, setPendingLaunch] = useState<
        | { kind: 'part'; partIndex: number; title: string; subtitle: string; skill: SkillType }
        | { kind: 'drill'; drill: QuestionTypeDrill; targets: ResolvedDrillTarget[]; targetIndex: number }
        | null
    >(null);

    useEffect(() => {
        if (!pendingLaunch) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setPendingLaunch(null);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [pendingLaunch]);

    // Build merged Question-Type catalog from live Supabase tables + local Cambridge fallback
    useEffect(() => {
        let isMounted = true;

        async function loadLiveDrillCatalog() {
            setIsLoadingCatalog(true);
            try {
                const [examsRes, sectionsRes, groupsRes, writingRes] = await Promise.all([
                    (supabase as any).from('exams').select('id, title, test_number').limit(300),
                    (supabase as any).from('sections').select('id, exam_id, test_id, part_number, total_questions').limit(1500),
                    (supabase as any).from('question_groups').select('id, section_id, question_type, instructions, start_question, end_question').limit(3000),
                    (supabase as any).from('writing_questions').select('id, source_type, book_or_set_number, test_number, module_type, task_type, prompt_text').limit(600),
                ]);

                const fallbackCatalog = buildLocalFallbackCatalog();
                const merged: Record<string, Record<string, ResolvedDrillTarget>> = {};

                const upsertTarget = (drillId: string, target: ResolvedDrillTarget) => {
                    if (!merged[drillId]) merged[drillId] = {};
                    const key = `${target.sourceType}-${target.category}-${target.bookNumber}-${target.testNumber}-${target.practicePart}`;
                    const existing = merged[drillId][key];
                    if (!existing) {
                        merged[drillId][key] = { ...target };
                    } else if (target.source === 'supabase' && existing.source === 'local') {
                        // Replace static fallback target with live Supabase metadata
                        merged[drillId][key] = { ...target };
                    } else if (target.source === existing.source) {
                        existing.questionCount += target.questionCount;
                    }
                };

                // Seed with local fallback first
                Object.entries(fallbackCatalog).forEach(([drillId, targets]) => {
                    targets.forEach((t) => upsertTarget(drillId, t));
                });

                // Index Supabase Reading & Listening question_groups
                const examMap: Record<string, any> = {};
                (examsRes?.data || []).forEach((ex: any) => {
                    examMap[String(ex.id)] = ex;
                });

                const sectionMap: Record<string, any> = {};
                (sectionsRes?.data || []).forEach((sec: any) => {
                    sectionMap[String(sec.id)] = sec;
                });

                (groupsRes?.data || []).forEach((qg: any) => {
                    const sec = sectionMap[String(qg.section_id)];
                    if (!sec) return;
                    const examId = String(sec.exam_id || sec.test_id || '');
                    const examRow = examMap[examId] || { id: examId };
                    const meta = parseExamMetaFromRow(examRow, sec.total_questions);
                    const startQ = Number(qg.start_question);
                    const endQ = Number(qg.end_question);
                    const qCount = !isNaN(startQ) && !isNaN(endQ) && endQ >= startQ
                        ? (endQ - startQ + 1)
                        : (meta.module === 'listening' ? 5 : 4);

                    const matchedIds = meta.module === 'listening'
                        ? matchListeningDrillIds(qg.question_type, qg.instructions || '')
                        : matchReadingDrillIds(qg.question_type, qg.instructions || '');

                    matchedIds.forEach((drillId) => {
                        upsertTarget(drillId, {
                            bookNumber: meta.bookNumber,
                            testNumber: meta.testNumber,
                            practicePart: Number(sec.part_number) || 1,
                            sourceType: 'cambridge',
                            category: meta.category,
                            examTitle: meta.examTitle,
                            questionType: qg.question_type || DRILL_CANONICAL_TYPE[drillId] || 'READING',
                            questionCount: qCount,
                            source: 'supabase',
                        });
                    });
                });

                // Index Supabase Writing prompts
                (writingRes?.data || []).forEach((wq: any) => {
                    const mod: 'academic' | 'general' =
                        wq.module_type === 'general' || wq.module_type === 'general_training'
                            ? 'general'
                            : 'academic';
                    const bookNum = Number(wq.book_or_set_number) || 18;
                    const testNum = Number(wq.test_number) || 1;
                    const srcType: 'cambridge' | 'mock_series' =
                        wq.source_type === 'mock_series' ? 'mock_series' : 'cambridge';
                    const partNum = wq.task_type === 'task_2' ? 2 : 1;

                    const matchedIds = matchWritingDrillIds(wq.task_type, mod, wq.prompt_text || '');
                    matchedIds.forEach((drillId) => {
                        upsertTarget(drillId, {
                            bookNumber: bookNum,
                            testNumber: testNum,
                            practicePart: partNum,
                            sourceType: srcType,
                            category: mod,
                            examTitle: `${srcType === 'mock_series' ? 'Mock Series' : 'Cambridge'} ${bookNum}${mod === 'general' ? ' (GT)' : ' Academic'} — Test ${testNum}`,
                            questionType: DRILL_CANONICAL_TYPE[drillId] || (wq.task_type || 'WRITING').toUpperCase(),
                            questionCount: 1,
                            source: 'supabase',
                        });
                    });
                });

                // Convert maps to cleanly sorted target arrays (Supabase first, Cambridge 7-21 before Mock Series / 100+)
                const finalCatalog: Record<string, ResolvedDrillTarget[]> = {};
                Object.entries(merged).forEach(([drillId, targetMap]) => {
                    finalCatalog[drillId] = Object.values(targetMap).sort((a, b) => {
                        if (a.source !== b.source) return a.source === 'supabase' ? -1 : 1;
                        const aStd = a.sourceType === 'cambridge' && a.bookNumber >= 7 && a.bookNumber <= 21 ? 0 : 1;
                        const bStd = b.sourceType === 'cambridge' && b.bookNumber >= 7 && b.bookNumber <= 21 ? 0 : 1;
                        if (aStd !== bStd) return aStd - bStd;
                        if (a.bookNumber !== b.bookNumber) return a.bookNumber - b.bookNumber;
                        if (a.testNumber !== b.testNumber) return a.testNumber - b.testNumber;
                        return a.practicePart - b.practicePart;
                    });
                });

                if (isMounted) {
                    setDrillCatalog(finalCatalog);
                }
            } catch (err) {
                console.warn('[PartPracticeHub] Live drill catalog fetch warning (using local Cambridge fallback):', err);
            } finally {
                if (isMounted) setIsLoadingCatalog(false);
            }
        }

        loadLiveDrillCatalog();
        return () => {
            isMounted = false;
        };
    }, []);

    React.useEffect(() => {
        const handlePracticeUpdate = (e: any) => {
            if (activeExam && e.detail && Array.isArray(e.detail) && e.detail.length > 0) {
                const latest = e.detail[0];
                if (latest) {
                    setActiveExam(null);
                    setSubmittedAttempt(latest);
                }
            }
        };
        window.addEventListener(PART_PRACTICE_UPDATED_EVENT, handlePracticeUpdate);
        return () => window.removeEventListener(PART_PRACTICE_UPDATED_EVENT, handlePracticeUpdate);
    }, [activeExam]);

    const books = useMemo(() => examMode === 'academic' ? ACADEMIC_BOOKS : GT_BOOKS, [examMode]);

    const filteredBooks = useMemo(() => {
        if (!searchQuery.trim()) return books;
        const q = searchQuery.toLowerCase();
        return books.filter(b => b.bookTitle.toLowerCase().includes(q) || String(b.bookNumber).includes(q));
    }, [books, searchQuery]);

    const selectedBookData = useMemo(() => {
        if (!selectedTest) return null;
        return books.find(b => b.bookId === selectedTest.bookId) ?? null;
    }, [books, selectedTest]);

    const skillConfig = SKILL_CONFIG[selectedSkill];
    const partCount = skillConfig.parts;
    const partLabel = skillConfig.partLabel;

    const getPartTitles = () => {
        switch (selectedSkill) {
            case 'reading': return READING_PASSAGE_TITLES;
            case 'listening': return LISTENING_SECTION_TITLES;
            case 'writing': return WRITING_TASK_TITLES;
            case 'speaking': return SPEAKING_PART_TITLES;
        }
    };

    const handleBookClick = (bookId: string) => {
        setExpandedBookId(prev => prev === bookId ? null : bookId);
    };

    const handleTestSelect = (bookId: string, testIndex: number) => {
        setSelectedTest({ bookId, testIndex });
    };

    const getResolvedTargetsForDrill = (drillId: string, skill: 'reading' | 'listening' | 'writing'): ResolvedDrillTarget[] => {
        const allTargets = drillCatalog[drillId] || [];
        if (allTargets.length === 0) return [];
        if (skill === 'listening') return allTargets;
        const modeMatches = allTargets.filter((t) => t.category === examMode);
        return modeMatches.length > 0 ? modeMatches : allTargets;
    };

    const handlePartClick = (partIndex: number) => {
        const bookTitle = selectedBookData?.bookTitle ?? 'Practice';
        const testLabel = selectedTest ? `Test ${selectedTest.testIndex + 1}` : '';
        const rawBookNum = selectedBookData?.bookNumber;
        const bookNumber = typeof rawBookNum === 'number' ? rawBookNum : (parseInt(String(rawBookNum), 10) || 7);
        const sourceType: 'cambridge' | 'mock_series' = selectedBookData?.category === 'mock_series' ? 'mock_series' : 'cambridge';
        const category: 'academic' | 'general' = examMode === 'general' ? 'general' : 'academic';

        setActivePartPracticeContext({
            module: selectedSkill,
            attempt_type: 'part',
            drill_name: `${partLabel} ${partIndex + 1}`,
        });

        setActiveExam({
            skill: selectedSkill,
            bookId: selectedTest?.bookId ?? '',
            testIndex: selectedTest?.testIndex ?? 0,
            partIndex,
            title: `${bookTitle} ${testLabel} — ${partLabel} ${partIndex + 1}`,
            bookNumber,
            category,
            sourceType,
        });
    };

    const launchResolvedDrillTarget = (
        drillMeta: { id: string; skill: 'reading' | 'listening' | 'writing'; title: string },
        targets: ResolvedDrillTarget[],
        index: number
    ) => {
        const safeIdx = ((index % targets.length) + targets.length) % targets.length;
        const target = targets[safeIdx];
        const filterType = target.questionType || DRILL_CANONICAL_TYPE[drillMeta.id] || drillMeta.title;

        setActivePartPracticeContext({
            module: drillMeta.skill,
            attempt_type: 'question_type',
            drill_name: drillMeta.title,
            question_type: filterType,
            scoped_target: `${drillMeta.title} (${target.examTitle} · Part ${target.practicePart})`,
        });

        setActiveExam({
            skill: drillMeta.skill,
            drillId: drillMeta.id,
            title: target.examTitle,
            drillName: drillMeta.title,
            questionTypeFilter: filterType,
            bookNumber: target.bookNumber,
            testNumber: target.testNumber,
            practicePart: target.practicePart,
            sourceType: target.sourceType,
            category: target.category,
            matchedTargets: targets,
            activeTargetIndex: safeIdx,
        });
    };

    const handleDrillClick = (drill: QuestionTypeDrill) => {
        const targets = getResolvedTargetsForDrill(drill.id, drill.skill);
        if (targets.length === 0) return;
        setPendingLaunch({ kind: 'drill', drill, targets, targetIndex: 0 });
    };

    const requestPartLaunch = (partIndex: number, title: string) => {
        const bookTitle = selectedBookData?.bookTitle ?? 'Practice';
        const testLabel = selectedTest ? `Test ${selectedTest.testIndex + 1}` : '';
        setPendingLaunch({
            kind: 'part',
            partIndex,
            title: `${bookTitle} ${testLabel} — ${partLabel} ${partIndex + 1}`,
            subtitle: title,
            skill: selectedSkill,
        });
    };

    const confirmPendingLaunch = () => {
        if (!pendingLaunch) return;
        const launch = pendingLaunch;
        setPendingLaunch(null);
        if (launch.kind === 'part') {
            handlePartClick(launch.partIndex);
        } else {
            launchResolvedDrillTarget(launch.drill, launch.targets, launch.targetIndex);
        }
    };

    const skillToneMap: Record<SkillType, StudySquircleTone> = {
        reading: 'sky',
        listening: 'emerald',
        writing: 'amber',
        speaking: 'slate',
    };

    const SkillIconMap: Record<SkillType, React.ComponentType<{ className?: string; strokeWidth?: number }>> = {
        reading: BookOpen,
        listening: Headphones,
        writing: PenTool,
        speaking: Mic,
    };

    /* ─── Post-Submit Inline Canvas ─── */
    if (submittedAttempt) {
        return (
            <div className="study-shell w-full min-h-screen">
                {submittedAttempt.module === 'writing' && (
                    <WritingEvaluationCanvas
                        {...adaptWritingPartPractice(submittedAttempt, () => setSubmittedAttempt(null), false)}
                    />
                )}
                {submittedAttempt.module === 'reading' && (
                    <IELTSAnalysisView
                        {...adaptReadingPartPractice(submittedAttempt, () => setSubmittedAttempt(null), false)}
                    />
                )}
                {submittedAttempt.module === 'listening' && (
                    <ListeningAnalysisModal
                        {...adaptListeningPartPractice(submittedAttempt, () => setSubmittedAttempt(null), false)}
                    />
                )}
                {submittedAttempt.module === 'speaking' && (
                    <SpeakingEvaluationCanvas
                        {...adaptSpeakingPartPractice(submittedAttempt, () => setSubmittedAttempt(null), false)}
                    />
                )}
            </div>
        );
    }

    /* ─── Exam Runner ─── */
    if (activeExam) {
        const isPracticeItem = 'bookId' in activeExam;
        const practicePart = isPracticeItem ? (activeExam.partIndex + 1) : activeExam.practicePart;
        const bookNumber = isPracticeItem ? (activeExam.bookNumber ?? 7) : activeExam.bookNumber;
        const testNumber = isPracticeItem ? (activeExam.testIndex + 1) : activeExam.testNumber;
        const sourceType: 'cambridge' | 'mock_series' = isPracticeItem ? (activeExam.sourceType ?? 'cambridge') : activeExam.sourceType;
        const category: 'academic' | 'general' = isPracticeItem
            ? (activeExam.category ?? (examMode === 'general' ? 'general' : 'academic'))
            : activeExam.category;
        const attemptType: 'part' | 'question_type' = isPracticeItem ? 'part' : 'question_type';
        const drillName = isPracticeItem ? undefined : activeExam.drillName;
        const questionTypeFilter = isPracticeItem ? undefined : activeExam.questionTypeFilter;
        const matchedTargets = !isPracticeItem ? (activeExam.matchedTargets || []) : [];
        const activeTargetIndex = !isPracticeItem ? (activeExam.activeTargetIndex ?? 0) : 0;
        const runnerKey = isPracticeItem
            ? `part-${activeExam.skill}-${bookNumber}-${testNumber}-${practicePart}`
            : `qt-${activeExam.drillId}-${bookNumber}-${testNumber}-${practicePart}-${activeTargetIndex}`;

        const handleExitExam = () => {
            setActivePartPracticeContext(null);
            setActiveExam(null);
        };

        const handleCycleDrill = (delta: number) => {
            if (isPracticeItem || matchedTargets.length <= 1) return;
            launchResolvedDrillTarget(
                { id: activeExam.drillId, skill: activeExam.skill, title: activeExam.drillName },
                matchedTargets,
                activeTargetIndex + delta
            );
        };

        return (
            <div className="h-[calc(100vh-32px)] bg-[#F2F2F2] flex flex-col overflow-hidden">
                <div className="study-glass-floating px-6 py-3 flex items-center justify-between gap-4 shrink-0 border-x-0 border-t-0 rounded-none">
                    <button
                        type="button"
                        onClick={handleExitExam}
                        className="study-glass-well hover:border-white/20 text-xs sm:text-sm font-medium text-zinc-200 hover:text-white flex items-center gap-2 px-3.5 py-1.5 rounded-[12px] transition-colors shrink-0 cursor-pointer"
                    >
                        <ArrowLeft className="w-4 h-4 text-amber-400" strokeWidth={1.75} />
                        <span>Back to Part Practice</span>
                    </button>
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="text-xs sm:text-sm font-semibold text-zinc-100 truncate">
                            {isPracticeItem
                                ? activeExam.title
                                : `${activeExam.skill.toUpperCase()} — ${activeExam.drillName} · ${activeExam.title} (Part ${practicePart})`}
                        </div>
                        {!isPracticeItem && matchedTargets.length > 1 && (
                            <button
                                type="button"
                                onClick={() => handleCycleDrill(1)}
                                className="study-glass-well hover:border-white/20 text-xs font-medium text-amber-300 hover:text-amber-200 px-3 py-1 rounded-[10px] transition-colors shrink-0 tabular-nums cursor-pointer"
                                title="Switch to another matching Cambridge drill for this question type"
                            >
                                Drill {activeTargetIndex + 1}/{matchedTargets.length} · Next →
                            </button>
                        )}
                    </div>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto">
                    {activeExam.skill === 'reading' && (
                        <IELTSReadingExam
                            key={runnerKey}
                            candidateEmail={userEmail}
                            mode="part-practice"
                            practicePart={practicePart}
                            bookNumber={bookNumber}
                            testNumber={testNumber}
                            sourceType={sourceType}
                            category={category}
                            attemptType={attemptType}
                            drillName={drillName}
                            questionTypeFilter={questionTypeFilter}
                            onExit={handleExitExam}
                        />
                    )}
                    {activeExam.skill === 'listening' && (
                        <IELTSListeningExam
                            key={runnerKey}
                            candidateEmail={userEmail}
                            mode="part-practice"
                            practicePart={practicePart}
                            bookNumber={bookNumber}
                            testNumber={testNumber}
                            sourceType={sourceType}
                            category={category}
                            attemptType={attemptType}
                            drillName={drillName}
                            questionTypeFilter={questionTypeFilter}
                            onExit={handleExitExam}
                        />
                    )}
                    {activeExam.skill === 'writing' && (
                        <IELTSWritingExam
                            key={runnerKey}
                            candidateEmail={userEmail}
                            mode="part-practice"
                            practicePart={practicePart}
                            bookNumber={bookNumber}
                            testNumber={testNumber}
                            sourceType={sourceType}
                            moduleType={category}
                            attemptType={attemptType}
                            drillName={drillName}
                            questionTypeFilter={questionTypeFilter}
                            onExit={handleExitExam}
                        />
                    )}
                    {activeExam.skill === 'speaking' && (
                        <SpeakingExamWorkspace
                            key={runnerKey}
                            candidateEmail={userEmail}
                            mode="part-practice"
                            practicePart={practicePart}
                            bookNumber={bookNumber}
                            testNumber={testNumber}
                            sourceType={sourceType}
                            category={category}
                            onExit={handleExitExam}
                        />
                    )}
                </div>
            </div>
        );
    }

    if (showHistory) {
        return (
            <PartPracticeHistoryMatrix
                onBack={() => setShowHistory(false)}
                userEmail={userEmail}
                initialTab={activeTab}
            />
        );
    }

    /* ─── Main Hub View ─── */
    return (
        <div className="study-shell min-h-screen h-auto overflow-y-auto p-4 sm:p-6 pb-24">
            <StudyAmbientField />

            <div className="relative z-10 max-w-6xl mx-auto flex flex-col">
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-6">
                    <div>
                        <h1 className="text-2xl font-extrabold text-white tracking-tight">Part Practice</h1>
                        <p className="text-xs text-zinc-400 mt-1">
                            Choose any section, book, and individual part
                        </p>
                    </div>
                    {/* Header Controls: History Button & Mode Switcher */}
                    <div className="flex items-center gap-3 flex-wrap">
                        <button
                            type="button"
                            onClick={() => setShowHistory(true)}
                            className="study-glass-well hover:border-white/20 px-3.5 py-2 rounded-[14px] text-xs font-semibold text-zinc-200 hover:text-white transition-colors flex items-center gap-2 cursor-pointer"
                            title="View comprehensive part practice telemetry and attempt logs"
                        >
                            <History className="w-3.5 h-3.5 text-amber-400" strokeWidth={1.75} />
                            <span>Part Practice History</span>
                        </button>

                        {/* Mode Switcher */}
                        <div className="study-glass-well p-1 rounded-full flex gap-1" role="tablist">
                            {[
                                { id: 'academic' as const, label: 'Academic' },
                                { id: 'general' as const, label: 'General Training' },
                            ].map((m) => {
                                const active = examMode === m.id;
                                return (
                                    <button
                                        key={m.id}
                                        type="button"
                                        role="tab"
                                        aria-selected={active}
                                        onClick={() => setExamMode(m.id)}
                                        className={`relative px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer z-10 ${
                                            active ? 'text-[#090A0E]' : 'text-zinc-400 hover:text-white'
                                        }`}
                                    >
                                        {active && (
                                            <motion.span
                                                layoutId="partPracticeModePill"
                                                transition={STUDY_TAB_SPRING}
                                                className="absolute inset-0 rounded-full bg-[#FAFAFA] shadow-sm -z-10"
                                            />
                                        )}
                                        <span>{m.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>

                {/* Sub-Tab Switcher */}
                <div className="study-glass-well p-1 rounded-full inline-flex gap-1 mb-6 w-fit" role="tablist">
                    {[
                        { id: 'parts' as const, label: 'Parts' },
                        { id: 'question_types' as const, label: 'Question types' },
                    ].map((tab) => {
                        const active = activeTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                role="tab"
                                aria-selected={active}
                                onClick={() => setActiveTab(tab.id)}
                                className={`relative px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition-colors cursor-pointer z-10 ${
                                    active ? 'text-[#090A0E]' : 'text-zinc-400 hover:text-white'
                                }`}
                            >
                                {active && (
                                    <motion.span
                                        layoutId="partPracticeTabPill"
                                        transition={STUDY_TAB_SPRING}
                                        className="absolute inset-0 rounded-full bg-[#FAFAFA] shadow-sm -z-10"
                                    />
                                )}
                                <span>{tab.label}</span>
                            </button>
                        );
                    })}
                </div>

                <AnimatePresence mode="wait">
                    {/* ═══ PARTS TAB ═══ */}
                    {activeTab === 'parts' && (
                        <motion.div
                            key="parts-tab"
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8 }}
                            transition={STUDY_SPRING}
                        >
                            {/* Recessed Glass Skill Capsule */}
                            <div className="study-glass-well rounded-[24px] p-1.5 grid grid-cols-2 sm:grid-cols-4 gap-1.5 mb-4">
                                {(Object.keys(SKILL_CONFIG) as SkillType[]).map((skill) => {
                                    const cfg = SKILL_CONFIG[skill];
                                    const isActive = selectedSkill === skill;
                                    const Icon = SkillIconMap[skill];
                                    const tone = skillToneMap[skill];
                                    return (
                                        <button
                                            key={skill}
                                            type="button"
                                            onClick={() => setSelectedSkill(skill)}
                                            className={`relative rounded-[18px] p-4 text-left transition-colors cursor-pointer z-10 ${
                                                isActive ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                                            }`}
                                        >
                                            {isActive && (
                                                <motion.span
                                                    layoutId="partPracticeSkillPill"
                                                    transition={STUDY_TAB_SPRING}
                                                    className="absolute inset-0 rounded-[18px] bg-[#1A1D26] border border-amber-500/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_8px_24px_-12px_rgba(0,0,0,0.75)] -z-10"
                                                />
                                            )}
                                            <StudySquircle tone={isActive ? 'amber' : tone} size="md" className="mb-3">
                                                <Icon className="w-4 h-4" strokeWidth={1.75} />
                                            </StudySquircle>
                                            <h3 className="text-white font-semibold text-sm">{cfg.label}</h3>
                                            <p className="text-zinc-400 text-xs mt-0.5 tabular-nums">{cfg.subtitle}</p>
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Skill Info Banner */}
                            {(() => {
                                const info = SKILL_INFO_BANNER[selectedSkill];
                                const ActiveIcon = SkillIconMap[selectedSkill];
                                return (
                                    <StudyGlassCard className="px-4 py-3.5 mb-6 flex items-center justify-between gap-4">
                                        <div className="flex items-center gap-3">
                                            <StudySquircle tone={skillToneMap[selectedSkill]} size="sm">
                                                <ActiveIcon className="w-4 h-4" strokeWidth={1.75} />
                                            </StudySquircle>
                                            <p className="text-zinc-200 text-xs sm:text-sm">{info.text}</p>
                                        </div>
                                        <span className="study-glass-well text-amber-300 text-xs font-semibold px-3 py-1 rounded-full shrink-0 tabular-nums">
                                            {info.tag}
                                        </span>
                                    </StudyGlassCard>
                                );
                            })()}

                            {/* Split Panel */}
                            <div className="flex flex-col md:flex-row gap-6">
                                {/* Left Panel — Book Tree */}
                                <div className="w-full md:w-[320px] shrink-0">
                                    {/* Search */}
                                    <div className="relative mb-4">
                                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400 pointer-events-none" strokeWidth={1.75} />
                                        <input
                                            type="text"
                                            placeholder="Search books..."
                                            value={searchQuery}
                                            onChange={(e) => setSearchQuery(e.target.value)}
                                            className="study-glass-well w-full rounded-[14px] pl-10 pr-4 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500/50 transition-colors"
                                        />
                                    </div>

                                    {/* Book List */}
                                    <StudyGlassCard className="p-2.5">
                                        <div className="space-y-1 max-h-[600px] overflow-y-auto study-scrollbar pr-1">
                                            {filteredBooks.map((book) => {
                                                const isExpanded = expandedBookId === book.bookId;
                                                const hasTestSelected = selectedTest?.bookId === book.bookId;
                                                return (
                                                    <div key={book.bookId}>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleBookClick(book.bookId)}
                                                            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-[14px] text-left transition-colors cursor-pointer ${
                                                                hasTestSelected
                                                                    ? 'bg-amber-500/12 border border-amber-500/35'
                                                                    : 'hover:bg-white/[0.04] border border-transparent'
                                                            }`}
                                                        >
                                                            <ChevronRight
                                                                className={`w-4 h-4 shrink-0 text-zinc-400 transition-transform ${
                                                                    isExpanded ? 'rotate-90 text-amber-400' : ''
                                                                }`}
                                                                strokeWidth={1.75}
                                                            />
                                                            <div className="flex-1 min-w-0">
                                                                <p className="text-sm font-medium text-white truncate">{book.bookTitle}</p>
                                                                <p className="text-[11px] text-zinc-400 tabular-nums">{book.tests.length} tests</p>
                                                            </div>
                                                        </button>
                                                        <AnimatePresence>
                                                            {isExpanded && (
                                                                <motion.div
                                                                    initial={{ opacity: 0, height: 0 }}
                                                                    animate={{ opacity: 1, height: 'auto' }}
                                                                    exit={{ opacity: 0, height: 0 }}
                                                                    transition={{ duration: 0.18 }}
                                                                    className="ml-6 pl-3 border-l border-white/[0.08] space-y-0.5 py-1 overflow-hidden"
                                                                >
                                                                    {book.tests.map((test) => {
                                                                        const isSelected = selectedTest?.bookId === book.bookId && selectedTest?.testIndex === test.testIndex;
                                                                        return (
                                                                            <button
                                                                                key={test.testIndex}
                                                                                type="button"
                                                                                onClick={() => handleTestSelect(book.bookId, test.testIndex)}
                                                                                className={`w-full flex items-center justify-between px-3 py-2 rounded-[10px] text-left transition-colors text-xs cursor-pointer ${
                                                                                    isSelected
                                                                                        ? 'bg-[#FAFAFA] text-[#090A0E] font-semibold'
                                                                                        : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
                                                                                }`}
                                                                            >
                                                                                <span>{test.label}</span>
                                                                                <span className={`text-[10px] tabular-nums ${isSelected ? 'text-zinc-700' : 'text-zinc-500'}`}>
                                                                                    {partCount} {partLabel.toLowerCase()}s
                                                                                </span>
                                                                            </button>
                                                                        );
                                                                    })}
                                                                </motion.div>
                                                            )}
                                                        </AnimatePresence>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </StudyGlassCard>
                                </div>

                                {/* Right Panel — Content */}
                                <div className="flex-1 min-w-0">
                                    {!selectedTest ? (
                                        <StudyGlassCard className="flex flex-col items-center justify-center p-12 text-center min-h-[440px]">
                                            <StudySquircle tone={skillToneMap[selectedSkill]} size="lg" className="mb-4">
                                                <BookOpen className="w-5 h-5" strokeWidth={1.75} />
                                            </StudySquircle>
                                            <h3 className="text-lg font-bold text-white mb-2">Select a Cambridge Book</h3>
                                            <p className="text-sm text-zinc-400 max-w-sm mb-6">
                                                Browse the book tree on the left to find the exact part to practise.
                                            </p>
                                            <div className="flex gap-2 flex-wrap justify-center">
                                                {['Cambridge IELTS 7', 'Cambridge IELTS 8', 'Cambridge IELTS 9', 'Cambridge IELTS 10'].map((label) => {
                                                    const num = parseInt(label.split(' ').pop() || '7');
                                                    const book = books.find((b) => b.bookNumber === num);
                                                    if (!book) return null;
                                                    return (
                                                        <button
                                                            key={label}
                                                            type="button"
                                                            onClick={() => { handleBookClick(book.bookId); setSearchQuery(''); }}
                                                            className="study-glass-well hover:border-amber-500/40 text-zinc-200 hover:text-amber-300 text-xs px-3.5 py-1.5 rounded-full transition-colors cursor-pointer"
                                                        >
                                                            {label}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </StudyGlassCard>
                                    ) : (
                                        <>
                                            {/* Header Banner */}
                                            <StudyGlassCard className="p-4 flex items-center gap-4 mb-5">
                                                <StudySquircle tone="amber" size="md">
                                                    <BookOpen className="w-4 h-4" strokeWidth={1.75} />
                                                </StudySquircle>
                                                <div>
                                                    <h3 className="text-sm font-bold text-white uppercase tracking-wide">
                                                        {selectedBookData?.bookTitle}
                                                    </h3>
                                                    <p className="text-xs text-zinc-400 mt-0.5 tabular-nums">
                                                        Test {selectedTest.testIndex + 1} — {partLabel}
                                                    </p>
                                                </div>
                                            </StudyGlassCard>

                                            {/* Part Cards */}
                                            <div className="space-y-3">
                                                {Array.from({ length: partCount }, (_, i) => {
                                                    const titles = getPartTitles();
                                                    const title = titles[i] || `${partLabel} ${i + 1}`;
                                                    const estTime =
                                                        selectedSkill === 'reading'
                                                            ? '20 min'
                                                            : selectedSkill === 'listening'
                                                                ? '10 min'
                                                                : selectedSkill === 'writing'
                                                                    ? '30 min'
                                                                    : '~8 min';
                                                    return (
                                                        <StudyGlassCard
                                                            key={i}
                                                            interactive
                                                            staggerIndex={i}
                                                            onClick={() => requestPartLaunch(i, title)}
                                                            className="p-5 flex items-center gap-4"
                                                        >
                                                            <StudySquircle tone={skillToneMap[selectedSkill]} size="md" className="font-bold tabular-nums">
                                                                {i + 1}
                                                            </StudySquircle>
                                                            <div className="flex-1 min-w-0">
                                                                <h4 className="text-white font-semibold text-sm">
                                                                    {partLabel} {i + 1}
                                                                </h4>
                                                                <p className="text-zinc-400 text-xs mt-0.5 truncate">{title}</p>
                                                            </div>
                                                            <span className="text-zinc-400 text-xs shrink-0 inline-flex items-center gap-1 tabular-nums">
                                                                <Clock className="w-3.5 h-3.5 text-zinc-500" strokeWidth={1.75} />
                                                                {estTime}
                                                            </span>
                                                            <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" strokeWidth={1.75} />
                                                        </StudyGlassCard>
                                                    );
                                                })}
                                            </div>
                                        </>
                                    )}
                                </div>
                            </div>
                        </motion.div>
                    )}

                    {/* ═══ QUESTION TYPES TAB ═══ */}
                    {activeTab === 'question_types' && (
                        <motion.div
                            key="question-types-tab"
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8 }}
                            transition={STUDY_SPRING}
                        >
                            <div className="mb-6 flex items-center justify-between gap-4">
                                <div>
                                    <h2 className="text-lg font-bold text-white">Practice by question type</h2>
                                    <p className="text-xs text-zinc-400 mt-1">
                                        Choose a Reading, Listening, or Writing question family. Practice with authentic Cambridge context and focused feedback.
                                    </p>
                                </div>
                                {isLoadingCatalog && (
                                    <span className="study-glass-well px-3 py-1 rounded-full text-[11px] text-amber-300 shrink-0">
                                        Syncing live question bank…
                                    </span>
                                )}
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                {/* Reading Drills */}
                                <div className="flex flex-col">
                                    <h3 className="text-sm font-bold text-white flex items-center gap-2.5 flex-shrink-0 pb-3">
                                        <StudySquircle tone="sky" size="sm">
                                            <BookOpen className="w-4 h-4" strokeWidth={1.75} />
                                        </StudySquircle>
                                        <span>Reading</span>
                                    </h3>
                                    <div className="space-y-2.5 pr-1">
                                        {READING_DRILLS.map((drill, idx) => {
                                            const targets = getResolvedTargetsForDrill(drill.id, 'reading');
                                            const liveDrillsCount = targets.length;
                                            const liveQuestionsCount = targets.reduce((sum, t) => sum + (t.questionCount || 1), 0);
                                            const isDisabled = liveDrillsCount === 0;
                                            return (
                                                <StudyGlassCard
                                                    key={drill.id}
                                                    interactive={!isDisabled}
                                                    staggerIndex={idx < 6 ? idx : undefined}
                                                    onClick={!isDisabled ? () => handleDrillClick(drill) : undefined}
                                                    className={`p-4 flex items-center gap-3 ${isDisabled ? 'opacity-45 cursor-not-allowed' : ''}`}
                                                >
                                                    <div className="flex-1 min-w-0">
                                                        <h4 className="text-sm font-semibold text-white capitalize">{drill.title}</h4>
                                                        <p className="text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                                                            {liveDrillsCount} {liveDrillsCount === 1 ? 'drill' : 'drills'} · {liveQuestionsCount} {liveQuestionsCount === 1 ? 'question' : 'questions'}
                                                        </p>
                                                        <p className="text-[11px] text-zinc-500 mt-1 line-clamp-1">{drill.description}</p>
                                                    </div>
                                                    <div className="study-glass-well text-sky-300 p-2 rounded-[10px] shrink-0">
                                                        <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
                                                    </div>
                                                </StudyGlassCard>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* Listening Drills */}
                                <div className="flex flex-col">
                                    <h3 className="text-sm font-bold text-white flex items-center gap-2.5 flex-shrink-0 pb-3">
                                        <StudySquircle tone="emerald" size="sm">
                                            <Headphones className="w-4 h-4" strokeWidth={1.75} />
                                        </StudySquircle>
                                        <span>Listening</span>
                                    </h3>
                                    <div className="space-y-2.5 pr-1">
                                        {LISTEN_DRILLS.map((drill, idx) => {
                                            const targets = getResolvedTargetsForDrill(drill.id, 'listening');
                                            const liveDrillsCount = targets.length;
                                            const liveQuestionsCount = targets.reduce((sum, t) => sum + (t.questionCount || 1), 0);
                                            const isDisabled = liveDrillsCount === 0;
                                            return (
                                                <StudyGlassCard
                                                    key={drill.id}
                                                    interactive={!isDisabled}
                                                    staggerIndex={idx < 6 ? idx : undefined}
                                                    onClick={!isDisabled ? () => handleDrillClick(drill) : undefined}
                                                    className={`p-4 flex items-center gap-3 ${isDisabled ? 'opacity-45 cursor-not-allowed' : ''}`}
                                                >
                                                    <div className="flex-1 min-w-0">
                                                        <h4 className="text-sm font-semibold text-white capitalize">{drill.title}</h4>
                                                        <p className="text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                                                            {liveDrillsCount} {liveDrillsCount === 1 ? 'drill' : 'drills'} · {liveQuestionsCount} {liveQuestionsCount === 1 ? 'question' : 'questions'}
                                                        </p>
                                                        <p className="text-[11px] text-zinc-500 mt-1 line-clamp-1">{drill.description}</p>
                                                    </div>
                                                    <div className="study-glass-well text-emerald-300 p-2 rounded-[10px] shrink-0">
                                                        <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
                                                    </div>
                                                </StudyGlassCard>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* Writing Drills */}
                                <div className="flex flex-col">
                                    <h3 className="text-sm font-bold text-white flex items-center gap-2.5 flex-shrink-0 pb-3">
                                        <StudySquircle tone="amber" size="sm">
                                            <PenTool className="w-4 h-4" strokeWidth={1.75} />
                                        </StudySquircle>
                                        <span>Writing</span>
                                    </h3>
                                    <div className="space-y-2.5 pr-1">
                                        {WRITING_DRILLS.map((drill, idx) => {
                                            const targets = getResolvedTargetsForDrill(drill.id, 'writing');
                                            const liveDrillsCount = targets.length;
                                            const liveQuestionsCount = targets.reduce((sum, t) => sum + (t.questionCount || 1), 0);
                                            const isDisabled = liveDrillsCount === 0;
                                            return (
                                                <StudyGlassCard
                                                    key={drill.id}
                                                    interactive={!isDisabled}
                                                    staggerIndex={idx < 6 ? idx : undefined}
                                                    onClick={!isDisabled ? () => handleDrillClick(drill) : undefined}
                                                    className={`p-4 flex items-center gap-3 ${isDisabled ? 'opacity-45 cursor-not-allowed' : ''}`}
                                                >
                                                    <div className="flex-1 min-w-0">
                                                        <h4 className="text-sm font-semibold text-white capitalize">{drill.title}</h4>
                                                        <p className="text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                                                            {liveDrillsCount} {liveDrillsCount === 1 ? 'drill' : 'drills'} · {liveQuestionsCount} {liveQuestionsCount === 1 ? 'question' : 'questions'}
                                                        </p>
                                                        <p className="text-[11px] text-zinc-500 mt-1 line-clamp-1">{drill.description}</p>
                                                    </div>
                                                    <div className="study-glass-well text-amber-300 p-2 rounded-[10px] shrink-0">
                                                        <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
                                                    </div>
                                                </StudyGlassCard>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>

            {/* Frosted Launch Confirmation Modal */}
            <AnimatePresence>
                {pendingLaunch && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 bg-[#090A0E]/80 backdrop-blur-md flex items-center justify-center p-4"
                        onClick={() => setPendingLaunch(null)}
                    >
                        <motion.div
                            initial={{ opacity: 0, scale: 0.96, y: 12 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.96, y: 12 }}
                            transition={STUDY_SPRING}
                            onClick={(e) => e.stopPropagation()}
                            className="study-glass-floating rounded-[22px] max-w-md w-full p-6 relative"
                        >
                            <button
                                type="button"
                                onClick={() => setPendingLaunch(null)}
                                className="absolute top-4 right-4 text-zinc-400 hover:text-white p-1.5 rounded-[10px] hover:bg-white/[0.06] transition-colors cursor-pointer"
                            >
                                <X className="w-4 h-4" strokeWidth={1.75} />
                            </button>

                            {pendingLaunch.kind === 'part' ? (
                                <>
                                    <div className="flex items-center gap-3 mb-4 pr-8">
                                        <StudySquircle tone="amber" size="md">
                                            {(() => {
                                                const Icon = SkillIconMap[pendingLaunch.skill];
                                                return <Icon className="w-4 h-4" strokeWidth={1.75} />;
                                            })()}
                                        </StudySquircle>
                                        <div>
                                            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                                                Ready to Launch · {SKILL_CONFIG[pendingLaunch.skill].label}
                                            </span>
                                            <h3 className="text-base font-bold text-white">{pendingLaunch.title}</h3>
                                        </div>
                                    </div>
                                    <div className="study-glass-well rounded-[14px] p-4 mb-5 space-y-1.5">
                                        <p className="text-xs text-zinc-300 font-medium">{pendingLaunch.subtitle}</p>
                                        <p className="text-[11px] text-zinc-400 tabular-nums">
                                            Target Pace: {SKILL_CONFIG[pendingLaunch.skill].subtitle} · Isolated Part Practice Mode
                                        </p>
                                    </div>
                                </>
                            ) : (
                                <>
                                    <div className="flex items-center gap-3 mb-4 pr-8">
                                        <StudySquircle tone="amber" size="md">
                                            {(() => {
                                                const Icon = SkillIconMap[pendingLaunch.drill.skill];
                                                return <Icon className="w-4 h-4" strokeWidth={1.75} />;
                                            })()}
                                        </StudySquircle>
                                        <div>
                                            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                                                Question Type Drill · {pendingLaunch.drill.skill}
                                            </span>
                                            <h3 className="text-base font-bold text-white">{pendingLaunch.drill.title}</h3>
                                        </div>
                                    </div>
                                    <p className="text-xs text-zinc-400 mb-3 leading-relaxed">
                                        {pendingLaunch.drill.description}
                                    </p>
                                    <div className="study-glass-well rounded-[14px] p-3.5 mb-5 space-y-2">
                                        <div className="flex items-center justify-between text-[11px] text-zinc-400">
                                            <span>Selected Cambridge Passage</span>
                                            <span className="tabular-nums text-amber-300 font-semibold">
                                                {pendingLaunch.targetIndex + 1} / {pendingLaunch.targets.length} available
                                            </span>
                                        </div>
                                        <p className="text-xs font-semibold text-white">
                                            {pendingLaunch.targets[pendingLaunch.targetIndex].examTitle} · Part{' '}
                                            {pendingLaunch.targets[pendingLaunch.targetIndex].practicePart}
                                        </p>
                                        {pendingLaunch.targets.length > 1 && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setPendingLaunch((prev) =>
                                                        prev && prev.kind === 'drill'
                                                            ? {
                                                                ...prev,
                                                                targetIndex: (prev.targetIndex + 1) % prev.targets.length,
                                                              }
                                                            : prev
                                                    )
                                                }
                                                className="text-[11px] font-semibold text-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
                                            >
                                                Cycle to another Cambridge source →
                                            </button>
                                        )}
                                    </div>
                                </>
                            )}

                            <div className="flex items-center gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => setPendingLaunch(null)}
                                    className="study-glass-well px-4 py-2.5 rounded-[14px] text-xs font-semibold text-zinc-300 hover:text-white transition-colors cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.98 }}
                                    transition={STUDY_SPRING}
                                    onClick={confirmPendingLaunch}
                                    className="flex-1 py-2.5 rounded-[14px] bg-[#FAFAFA] hover:bg-white text-[#090A0E] text-xs font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                                >
                                    <Play className="w-3.5 h-3.5 fill-current" strokeWidth={1.75} />
                                    <span>Launch Practice</span>
                                </motion.button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default PartPracticeHub;
