import React, { useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { CheckCircle2, AlertTriangle, XCircle, Info, X, ExternalLink } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface NotificationToastProps {
  setActiveTab?: (tab: string) => void;
  setSelectedPermohonanId?: (id: string) => void;
}

export const NotificationToast: React.FC<NotificationToastProps> = ({
  setActiveTab,
  setSelectedPermohonanId
}) => {
  const { activeToast, setActiveToast, markNotificationAsRead } = useApp();

  useEffect(() => {
    if (activeToast) {
      const timer = setTimeout(() => {
        setActiveToast(null);
      }, 6000);
      return () => clearTimeout(timer);
    }
  }, [activeToast, setActiveToast]);

  if (!activeToast) return null;

  const getIcon = () => {
    switch (activeToast.tipe) {
      case 'SUCCESS':
        return <CheckCircle2 className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-500 shrink-0" />;
      case 'WARNING':
        return <AlertTriangle className="w-5 h-5 sm:w-6 sm:h-6 text-amber-500 shrink-0" />;
      case 'DANGER':
        return <XCircle className="w-5 h-5 sm:w-6 sm:h-6 text-rose-500 shrink-0" />;
      default:
        return <Info className="w-5 h-5 sm:w-6 sm:h-6 text-sky-500 shrink-0" />;
    }
  };

  const getBorderColor = () => {
    switch (activeToast.tipe) {
      case 'SUCCESS': return 'border-emerald-500 bg-emerald-50/95';
      case 'WARNING': return 'border-amber-500 bg-amber-50/95';
      case 'DANGER': return 'border-rose-500 bg-rose-50/95';
      default: return 'border-sky-500 bg-sky-50/95';
    }
  };

  const handleOpen = () => {
    markNotificationAsRead(activeToast.id);
    if (activeToast.linkId && setSelectedPermohonanId) {
      setSelectedPermohonanId(activeToast.linkId);
    }
    if (setActiveTab) {
      setActiveTab(activeToast.linkId ? (activeToast.targetTab || 'dashboard') : 'notifikasi');
    }
    setActiveToast(null);
  };

  return (
    <AnimatePresence>
      <motion.div 
        initial={{ opacity: 0, y: -40, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -20, scale: 0.96 }}
        className="fixed top-[4.5rem] sm:top-20 left-3 right-3 sm:left-auto sm:right-6 z-50 max-w-none sm:max-w-md w-auto sm:w-full print:hidden"
      >
        <div className={`p-3.5 sm:p-4 rounded-xl border-l-4 shadow-xl backdrop-blur-md ${getBorderColor()} text-slate-800 flex items-start gap-3 relative`}>
          {getIcon()}
          <div className="flex-1 min-w-0 pr-6">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-white/80 text-slate-700">
                Notifikasi Real-time
              </span>
              <span className="text-[11px] text-slate-500">{activeToast.tanggal}</span>
            </div>
            <h4 className="font-bold text-xs sm:text-sm text-slate-900 mt-1">{activeToast.judul}</h4>
            <p className="text-[11px] sm:text-xs text-slate-700 mt-1 leading-relaxed">{activeToast.pesan}</p>
            {(activeToast.linkId || setActiveTab) && (
              <button
                type="button"
                onClick={handleOpen}
                className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-bold text-[#023e8a] hover:underline cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{activeToast.linkId ? 'Buka Berkas' : 'Lihat Kotak Masuk'}</span>
              </button>
            )}
          </div>
          <button 
            onClick={() => setActiveToast(null)}
            className="absolute top-2.5 right-2.5 text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-black/5 transition cursor-pointer"
            title="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </motion.div>
    </AnimatePresence>
  );
};
