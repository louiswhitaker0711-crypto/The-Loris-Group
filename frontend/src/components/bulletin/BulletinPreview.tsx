// The bulletin preview on a laptop, shared by the Quality and KPI bulletins.
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, Image } from 'react-native';
import { OriginModal as Modal } from '../ui/OriginModal';
import { Ionicons } from '@expo/vector-icons';
import { useColors, fonts } from '../../theme/ThemeContext';
import { toast } from '../../utils/toast';
import { showAlert } from '../../utils/showAlert';
import { exportPdfFromHtml, CapturedImage } from '../../utils/deliverPdf';

// The bulletin on a laptop (the Owner, 10 Nov 2026): a preview, then Copy &
// open WhatsApp (paste with ⌘V into the chat), Download picture, or Print /
// PDF. No Share…: WhatsApp on a Mac isn't in the Mac's share menu.
export function BulletinPreview({ img, onClose }: { img: CapturedImage & { title: string; html: string }; onClose: () => void }) {
  const c = useColors();
  const s = useMemo(() => previewStyles(c), [c]);
  const [ratio, setRatio] = useState(0.5);
  useEffect(() => { Image.getSize(img.dataUrl, (w, h) => { if (w && h) setRatio(w / h); }, () => {}); }, [img.dataUrl]);
  const nav: any = typeof navigator !== 'undefined' ? navigator : {};
  const canCopy = !!(nav.clipboard?.write && typeof (globalThis as any).ClipboardItem !== 'undefined');
  const copyAndOpen = async () => {
    try {
      const Item = (globalThis as any).ClipboardItem;
      await nav.clipboard.write([new Item({ 'image/png': img.blob })]);
      toast.success('Copied. Pick the chat in WhatsApp and press ⌘V (Ctrl+V on Windows).');
    } catch {
      toast.error('Couldn’t copy the picture here. Use Download, then drag it into WhatsApp.');
    }
    // The WhatsApp app on the laptop (the Owner, 10 Nov 2026); WhatsApp Web
    // only if the app doesn't open (nothing takes the focus away).
    let left = false;
    const away = () => { left = true; };
    window.addEventListener('blur', away);
    document.addEventListener('visibilitychange', away);
    try { window.location.href = 'whatsapp://send'; } catch { /* ignore */ }
    setTimeout(() => {
      window.removeEventListener('blur', away);
      document.removeEventListener('visibilitychange', away);
      if (!left) { try { window.open('https://web.whatsapp.com/', '_blank', 'noopener'); } catch { /* ignore */ } }
    }, 2500);
  };
  const download = () => {
    const a = document.createElement('a');
    a.href = img.dataUrl; a.download = img.filename; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
  };
  const print = async () => {
    onClose();
    try { await exportPdfFromHtml(img.html, { filename: img.filename.replace(/\.png$/i, '.pdf'), dialogTitle: img.title, width: 612, sizeToContent: true }); }
    catch (e: any) { showAlert('Could not print the bulletin', e?.message || 'Try again.'); }
  };
  const btn = (label: string, icon: any, onPress: () => void, primary = false, testID?: string) => (
    <Pressable onPress={onPress} style={[s.btn, primary && s.btnPrimary]} accessibilityRole="button" testID={testID}>
      <Ionicons name={icon} size={16} color={primary ? c.onPrimary : c.primary} />
      <Text style={[s.btnText, primary && { color: c.onPrimary }]}>{label}</Text>
    </Pressable>
  );
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <View style={s.sheet}>
          <View style={s.head}>
            <Text style={s.title}>{img.title}</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" testID="bulletin-preview-close">
              <Ionicons name="close" size={22} color={c.textMuted} />
            </Pressable>
          </View>
          <ScrollView style={s.scroll} contentContainerStyle={{ alignItems: 'center' }}>
            <Image source={{ uri: img.dataUrl }} style={[s.img, { aspectRatio: ratio }]} resizeMode="contain" />
          </ScrollView>
          <View style={s.row}>
            {canCopy && btn('Copy & open WhatsApp', 'logo-whatsapp', copyAndOpen, true, 'bulletin-whatsapp')}
            {btn('Download picture', 'download-outline', download, false, 'bulletin-download')}
            {btn('Print / PDF', 'print-outline', print, false, 'bulletin-print')}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const previewStyles = (c: any) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  sheet: { width: '100%', maxWidth: 560, maxHeight: '92%', backgroundColor: c.surface || c.background, borderRadius: 16, padding: 16, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontFamily: fonts.bodySemibold, fontSize: 16, color: c.text, flex: 1 },
  scroll: { flexGrow: 0, maxHeight: 560, borderRadius: 10, borderWidth: 1, borderColor: c.border, backgroundColor: c.background },
  img: { width: 500, maxWidth: '100%' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 999, borderWidth: 1, borderColor: c.border, backgroundColor: c.background },
  btnPrimary: { backgroundColor: c.primary, borderColor: c.primary },
  btnText: { fontFamily: fonts.bodySemibold, fontSize: 13, color: c.primary },
});
