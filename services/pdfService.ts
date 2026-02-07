
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { BudgetItem, ClientInfo } from '../types';

/**
 * Converte URL em Base64 para o PDF de forma segura.
 * Se falhar, retorna null para não travar o processo.
 */
const getBase64ImageFromURL = (url: string): Promise<string | null> => {
  return new Promise((resolve) => {
    const img = new Image();
    img.setAttribute('crossOrigin', 'anonymous');
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0);
        const dataURL = canvas.toDataURL('image/png');
        resolve(dataURL);
      } catch (e) {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
    
    // Timeout de segurança para evitar espera infinita em links quebrados
    setTimeout(() => resolve(null), 5000);
  });
};

export const generatePDF = async (items: BudgetItem[], client: ClientInfo) => {
  const doc = new jsPDF();
  const totalPrice = items.reduce((sum, item) => sum + item.total, 0);

  // 1. Pré-carregar imagens dos itens para o PDF
  const imageCache: Record<number, string | null> = {};
  await Promise.all(
    items.map(async (item) => {
      if (item.imagem) {
        imageCache[item.id] = await getBase64ImageFromURL(item.imagem);
      }
    })
  );

  // 2. Cabeçalho: Logo
  try {
    const logoUrl = 'https://i.postimg.cc/dts7TZmg/ARTBRASIL.png';
    const base64Logo = await getBase64ImageFromURL(logoUrl);
    if (base64Logo) {
      doc.addImage(base64Logo, 'PNG', 15, 10, 35, 12);
    }
  } catch (e) {
    console.warn('Falha ao carregar logo no PDF');
  }

  // 3. Título e Data
  doc.setFontSize(18);
  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'bold');
  doc.text('ORÇAMENTO', 195, 20, { align: 'right' });
  
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  const dateStr = client.date ? new Date(client.date + 'T12:00:00').toLocaleDateString('pt-BR') : new Date().toLocaleDateString('pt-BR');
  doc.text(`Emissão: ${dateStr}`, 195, 26, { align: 'right' });

  // 4. Informações do Cliente
  doc.setDrawColor(241, 245, 249);
  doc.line(15, 35, 195, 35);
  
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('DADOS DO CLIENTE:', 15, 43);
  
  doc.setFontSize(11);
  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'bold');
  doc.text(client.name || 'Consumidor Final', 15, 49);
  
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  if (client.phone) {
    doc.text(`Contato: ${client.phone}`, 15, 55);
  }

  // 5. Tabela de Itens
  const tableData = items.map(item => [
    '', // Espaço reservado para a foto
    item.nome,
    `${item.cm} cm`,
    item.quantity.toString(),
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(item.valor),
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(item.total),
  ]);

  autoTable(doc, {
    startY: 65,
    head: [['FOTO', 'PRODUTO', 'TAM.', 'QTD', 'VALOR UN.', 'TOTAL']],
    body: tableData,
    theme: 'striped',
    headStyles: { 
      fillColor: [79, 70, 229], 
      textColor: [255, 255, 255],
      fontSize: 9,
      fontStyle: 'bold',
      halign: 'center'
    },
    styles: {
      fontSize: 9,
      cellPadding: 4,
      valign: 'middle'
    },
    columnStyles: {
      0: { cellWidth: 20 },
      1: { cellWidth: 'auto' },
      2: { halign: 'center', cellWidth: 20 },
      3: { halign: 'center', cellWidth: 15 },
      4: { halign: 'right', cellWidth: 30 },
      5: { halign: 'right', cellWidth: 30 },
    },
    // Definir altura mínima da linha para caber a imagem
    didParseCell: (data) => {
        if (data.section === 'body') {
            data.cell.styles.minCellHeight = 20;
        }
    },
    // Desenhar a imagem após criar a célula
    didDrawCell: (data) => {
      if (data.section === 'body' && data.column.index === 0) {
        const item = items[data.row.index];
        const base64 = imageCache[item.id];
        if (base64) {
          const padding = 2;
          const imgSize = 16;
          doc.addImage(
            base64, 
            'PNG', 
            data.cell.x + (data.cell.width - imgSize) / 2, 
            data.cell.y + (data.cell.height - imgSize) / 2, 
            imgSize, 
            imgSize
          );
        }
      }
    },
    margin: { left: 15, right: 15 }
  });

  // 6. Rodapé e Totais
  // @ts-ignore
  const finalY = doc.lastAutoTable.finalY || 150;
  
  const pageHeight = doc.internal.pageSize.getHeight();
  let currentY = finalY + 10;

  // Se o total for ficar fora da página, cria nova página
  if (currentY + 40 > pageHeight) {
    doc.addPage();
    currentY = 20;
  }

  // Caixa de Total
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(130, currentY, 65, 15, 2, 2, 'F');
  
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('TOTAL DO PEDIDO:', 135, currentY + 9);
  
  doc.setFontSize(14);
  doc.setTextColor(79, 70, 229);
  const totalStr = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(totalPrice);
  doc.text(totalStr, 190, currentY + 9, { align: 'right' });

  // Mensagem Final
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'italic');
  doc.text('Art Brasil Imagens - Devoção em cada detalhe.', 105, currentY + 30, { align: 'center' });
  doc.text('Orçamento válido por 15 dias. Sujeito a alteração de estoque.', 105, currentY + 34, { align: 'center' });

  // 7. Salvar
  const fileName = `Orcamento_${(client.name || 'Cliente').replace(/\s/g, '_')}_${dateStr.replace(/\//g, '-')}.pdf`;
  doc.save(fileName);
};
