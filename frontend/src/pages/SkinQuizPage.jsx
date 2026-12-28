import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { FiStar, FiCheck, FiArrowRight, FiRotateCcw } from 'react-icons/fi';
import ProductCard from '../components/common/ProductCard';
import { quizAPI } from '../services/api';

const questions = [
  {
    id: 'skinType',
    title: 'What is your primary skin type?',
    subtitle: 'Select how your skin feels on a normal day without products',
    options: [
      { label: 'Oily & Shiny', value: 'Oily', desc: 'Excess sebum, visible pores' },
      { label: 'Dry & Tight', value: 'Dry', desc: 'Flakiness, rough texture' },
      { label: 'Combination', value: 'Combination', desc: 'Oily T-zone, dry cheeks' },
      { label: 'Sensitive', value: 'Sensitive', desc: 'Prone to redness or irritation' },
      { label: 'Normal / Balanced', value: 'Normal', desc: 'Comfortable, well-balanced' }
    ]
  },
  {
    id: 'concerns',
    title: 'What is your main skincare goal?',
    subtitle: 'We will target key actives specifically for this result',
    options: [
      { label: 'Radiant Luminous Glow', value: 'Glow', desc: 'Vitamin C & Ferulic boosters' },
      { label: 'Deep 72-Hour Hydration', value: 'Hydration', desc: 'Peptides & Ceramide complexes' },
      { label: 'Anti-Aging & Firmness', value: 'Anti-Aging', desc: 'Retinoids & Firming Peptides' },
      { label: 'Barrier Repair & Soothing', value: 'Barrier Repair', desc: 'Centella & Niacinamide' },
      { label: 'Clear & Blemish Control', value: 'Brightening', desc: 'Salicylic & Zinc PCA' }
    ]
  },
  {
    id: 'ageGroup',
    title: 'What is your age group?',
    subtitle: 'Helps us tailor anti-aging and cell-turnover recommendations',
    options: [
      { label: 'Under 25', value: '18-24', desc: 'Prevention & Hydration' },
      { label: '25 – 34', value: '25-34', desc: 'Early Defense & Radiance' },
      { label: '35 – 49', value: '35-49', desc: 'Collagen Support & Plumping' },
      { label: '50+', value: '50+', desc: 'Deep Restorative Repair' }
    ]
  }
];

const SkinQuizPage = () => {
  const [currentStep, setCurrentStep] = useState(0);
  const [answers, setAnswers] = useState({ skinType: '', concerns: [], ageGroup: '' });
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState(null);

  const handleSelectOption = (questionId, value) => {
    if (questionId === 'concerns') {
      setAnswers({ ...answers, concerns: [value] });
    } else {
      setAnswers({ ...answers, [questionId]: value });
    }
  };

  const handleNext = () => {
    if (currentStep < questions.length - 1) {
      setCurrentStep(currentStep + 1);
    } else {
      submitQuiz();
    }
  };

  const submitQuiz = async () => {
    setLoading(true);
    try {
      const { data } = await quizAPI.submitQuiz(answers);
      setResults(data);
      toast.success('✨ Your Custom AI Skin Routine is Ready!');
    } catch (err) {
      toast.error('Failed to analyze quiz results');
    } finally {
      setLoading(false);
    }
  };

  const resetQuiz = () => {
    setCurrentStep(0);
    setAnswers({ skinType: '', concerns: [], ageGroup: '' });
    setResults(null);
  };

  return (
    <div className="min-h-screen bg-[#faf8f5] pt-24 pb-20">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        {!results ? (
          <div className="bg-white rounded-3xl p-8 sm:p-12 border border-cream shadow-xl">
            {/* Progress Bar */}
            <div className="flex items-center justify-between mb-8">
              <span className="text-xs font-bold uppercase tracking-widest text-gold flex items-center gap-1">
                <FiStar className="animate-spin" /> AI Skin Diagnostics
              </span>
              <span className="text-xs font-bold text-navy">
                Step {currentStep + 1} of {questions.length}
              </span>
            </div>

            <div className="w-full bg-cream/40 h-2 rounded-full overflow-hidden mb-10">
              <div
                className="bg-rose h-full transition-all duration-500"
                style={{ width: `${((currentStep + 1) / questions.length) * 100}%` }}
              />
            </div>

            {/* Question Box */}
            <AnimatePresence mode="wait">
              <motion.div
                key={currentStep}
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-6"
              >
                <h2 className="font-serif text-3xl sm:text-4xl font-bold text-navy">
                  {questions[currentStep].title}
                </h2>
                <p className="text-xs text-gray-500">{questions[currentStep].subtitle}</p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4">
                  {questions[currentStep].options.map((opt) => {
                    const isSelected =
                      questions[currentStep].id === 'concerns'
                        ? answers.concerns.includes(opt.value)
                        : answers[questions[currentStep].id] === opt.value;

                    return (
                      <div
                        key={opt.value}
                        onClick={() => handleSelectOption(questions[currentStep].id, opt.value)}
                        className={`p-5 rounded-2xl border cursor-pointer transition-all ${
                          isSelected
                            ? 'bg-rose/15 border-rose shadow-md'
                            : 'bg-[#faf8f5] border-cream hover:border-rose/50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <h4 className="font-serif font-bold text-navy text-lg">{opt.label}</h4>
                          <div
                            className={`w-6 h-6 rounded-full border flex items-center justify-center ${
                              isSelected ? 'bg-rose border-rose text-navy' : 'border-gray-300'
                            }`}
                          >
                            {isSelected && <FiCheck className="w-4 h-4" />}
                          </div>
                        </div>
                        <p className="text-xs text-gray-500 mt-1">{opt.desc}</p>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            </AnimatePresence>

            {/* Controls */}
            <div className="mt-10 pt-6 border-t border-cream flex justify-between items-center">
              <button
                disabled={currentStep === 0}
                onClick={() => setCurrentStep(currentStep - 1)}
                className="text-xs font-bold text-gray-400 hover:text-navy disabled:opacity-30"
              >
                Previous Question
              </button>

              <button
                onClick={handleNext}
                disabled={
                  questions[currentStep].id === 'concerns'
                    ? answers.concerns.length === 0
                    : !answers[questions[currentStep].id]
                }
                className="px-8 py-3.5 bg-navy text-cream font-bold text-xs uppercase tracking-widest rounded-full hover:bg-rose-dark hover:text-navy transition shadow-md disabled:opacity-50 flex items-center gap-2"
              >
                {currentStep === questions.length - 1 ? (
                  loading ? 'Analyzing Skin Profile...' : 'View My Custom Regimen'
                ) : (
                  <>Next Question <FiArrowRight /></>
                )}
              </button>
            </div>
          </div>
        ) : (
          /* RESULTS DISPLAY */
          <div className="space-y-8">
            <div className="bg-navy text-cream p-8 sm:p-12 rounded-3xl border border-rose/30 shadow-2xl">
              <div className="flex items-center justify-between">
                <span className="px-3 py-1 bg-rose text-navy font-bold text-xs uppercase tracking-widest rounded-full">
                  ✨ Custom AI Skin Prescript
                </span>
                <button
                  onClick={resetQuiz}
                  className="text-xs text-rose hover:underline flex items-center gap-1 font-bold"
                >
                  <FiRotateCcw /> Retake Quiz
                </button>
              </div>

              <h2 className="font-serif text-3xl sm:text-5xl font-bold text-cream mt-4">
                Your Bespoke Beauty Routine
              </h2>
              <p className="text-xs sm:text-sm text-gray-300 mt-2">
                Based on your <span className="text-rose font-bold">{answers.skinType}</span> skin profile and goal for{' '}
                <span className="text-rose font-bold">{answers.concerns.join(', ')}</span>.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {results.recommendedProducts?.map((prod) => (
                <ProductCard key={prod._id} product={prod} />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default SkinQuizPage;
