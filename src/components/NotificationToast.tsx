import React, { useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { Bell, CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

export const NotificationToast: React.FC = () => {
  const { activeToast, setActiveToast } = useApp();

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
        return <CheckCircle2 className="w-6 h-6 text-emerald-500 shrink-0" />;
      case 'WARNING':
        return <AlertTriangle className="w-6 h-6 text-amber-500 shrink-0" />;
      case 'DANGER':
        return <XCircle className="w-6 h-6 text-rose-500 shrink-0" />;
      default:
        return <Info className="w-6 h-6 text-sky-500 shrink-0" />;
    }
  };

  const getBorderColor = () => {
    switch (activeToast.tipe) {
      case 'SUCCESS': return 'border-emerald-500 bg-emerald-50/90';
      case 'WARNING': return 'border-amber-500 bg-amber-50/90';
      case 'DANGER': return 'border-rose-500 bg-rose-50/90';
      default: return 'border-sky-500 bg-sky-50/90';
    }
  };

  return (
    <AnimatePresence>
      <motion.div 
        initial={{ opacity: 0, y: -50, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -20, scale: 0.95 }}
        className="fixed top-20 right-6 z-50 max-w-md w-full print:hidden"
      >
        <div className={`p-4 rounded-xl border-l-4 shadow-xl backdrop-blur-md ${getBorderColor()} text-slate-800 flex items-start gap-3 relative`}>
          {getIcon()}
          <div className="flex-1 pr-6">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-white/80 text-slate-700">
                Notifikasi Real-time
              </span>
              <span className="text-xs text-slate-500">{activeToast.tanggal}</span>
            </div>
            <h4 className="font-bold text-sm text-slate-900 mt-1">{activeToast.judul}</h4>
            <p className="text-xs text-slate-700 mt-1 leading-relaxed">{activeToast.pesan}</p>
          </div>
          <button 
            onClick={() => setActiveToast(null)}
            className="absolute top-3 right-3 text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-black/5 transition"
            title="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </motion.div>
    </AnimatePresence>
  );
};
