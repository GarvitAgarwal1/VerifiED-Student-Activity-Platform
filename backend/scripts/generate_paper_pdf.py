import os
import sys
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.units import inch, cm
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT, TA_RIGHT
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether, HRFlowable
)
from reportlab.pdfgen import canvas

class NumberedCanvas(canvas.Canvas):
    def __init__(self, *args, **kwargs):
        super(NumberedCanvas, self).__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_header_footer(num_pages)
            super(NumberedCanvas, self).showPage()
        super(NumberedCanvas, self).save()

    def draw_header_footer(self, page_count):
        self.saveState()
        self.setFont("Helvetica", 8)
        self.setFillColor(colors.HexColor("#64748b"))
        
        # Header (Pages > 1)
        if self._pageNumber > 1:
            self.drawString(54, 842 - 36, "IEEE Final Year Project Review Paper — Department of CSE, SKIT Jaipur")
            self.drawRightString(595 - 54, 842 - 36, "verifiED Project Review")
            self.setStrokeColor(colors.HexColor("#e2e8f0"))
            self.setLineWidth(0.5)
            self.line(54, 842 - 42, 595 - 54, 842 - 42)
            
        # Footer
        self.setStrokeColor(colors.HexColor("#e2e8f0"))
        self.setLineWidth(0.5)
        self.line(54, 48, 595 - 54, 48)
        self.drawString(54, 34, "Swami Keshvanand Institute of Technology, Management & Gramothan (SKIT)")
        page_text = f"Page {self._pageNumber} of {page_count}"
        self.drawRightString(595 - 54, 34, page_text)
        self.restoreState()


def build_pdf(output_path):
    doc = SimpleDocTemplate(
        output_path,
        pagesize=A4,
        leftMargin=45,
        rightMargin=45,
        topMargin=50,
        bottomMargin=55
    )

    styles = getSampleStyleSheet()

    # Custom Typography Styles
    title_style = ParagraphStyle(
        'DocTitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=16,
        leading=20,
        alignment=TA_CENTER,
        textColor=colors.HexColor('#0f172a'),
        spaceAfter=10
    )

    authors_style = ParagraphStyle(
        'Authors',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=9.5,
        leading=14,
        alignment=TA_CENTER,
        textColor=colors.HexColor('#1e293b')
    )

    affil_style = ParagraphStyle(
        'Affiliation',
        parent=styles['Normal'],
        fontName='Helvetica-Oblique',
        fontSize=8.5,
        leading=12,
        alignment=TA_CENTER,
        textColor=colors.HexColor('#475569'),
        spaceAfter=14
    )

    abstract_title = ParagraphStyle(
        'AbsTitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=9.5,
        leading=12,
        textColor=colors.HexColor('#1e1b4b'),
        alignment=TA_LEFT
    )

    abstract_body = ParagraphStyle(
        'AbsBody',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=8.5,
        leading=12,
        alignment=TA_JUSTIFY,
        textColor=colors.HexColor('#1e293b')
    )

    h1_style = ParagraphStyle(
        'Heading1_Custom',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=11,
        leading=15,
        textColor=colors.HexColor('#1e1b4b'),
        spaceBefore=14,
        spaceAfter=6,
        keepWithNext=True
    )

    h2_style = ParagraphStyle(
        'Heading2_Custom',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=9.5,
        leading=13,
        textColor=colors.HexColor('#334155'),
        spaceBefore=9,
        spaceAfter=4,
        keepWithNext=True
    )

    body_style = ParagraphStyle(
        'Body_Custom',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=8.5,
        leading=12.5,
        alignment=TA_JUSTIFY,
        textColor=colors.HexColor('#1e293b'),
        spaceAfter=7
    )

    bullet_style = ParagraphStyle(
        'Bullet_Custom',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=8.5,
        leading=12,
        alignment=TA_LEFT,
        leftIndent=14,
        textColor=colors.HexColor('#1e293b'),
        spaceAfter=4
    )

    th_style = ParagraphStyle(
        'TableHeader',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=7.5,
        leading=9.5,
        alignment=TA_CENTER,
        textColor=colors.white
    )

    tb_style = ParagraphStyle(
        'TableBody',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=7,
        leading=9,
        alignment=TA_LEFT,
        textColor=colors.HexColor('#1e293b')
    )

    tb_bold = ParagraphStyle(
        'TableBodyBold',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=7,
        leading=9,
        alignment=TA_CENTER,
        textColor=colors.HexColor('#0f172a')
    )

    ref_style = ParagraphStyle(
        'RefStyle',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=7.5,
        leading=10.5,
        alignment=TA_LEFT,
        leftIndent=18,
        firstLineIndent=-18,
        textColor=colors.HexColor('#1e293b'),
        spaceAfter=3.5
    )

    story = []

    # Title Block
    story.append(Paragraph("Automated Verification and Management of Student Co-Curricular Activities: A Comprehensive Literature Survey and Architectural Framework", title_style))
    story.append(Spacer(1, 2))

    story.append(Paragraph("<b>Garvit Agarwal<sup>1</sup>, Gautam Rajpurohit<sup>2</sup>, Kushal Kumar<sup>3</sup>, Vishnu C<sup>4</sup></b>", authors_style))
    story.append(Spacer(1, 2))
    story.append(Paragraph("Department of Computer Science & Engineering<br/>Swami Keshvanand Institute of Technology, Management & Gramothan (SKIT), Jaipur, Rajasthan, India<br/>Email: <i>{agarwalg682, gautamrajpurohit044, kjay45371, b230284}@skit.ac.in</i>", affil_style))
    story.append(Spacer(1, 4))

    # Abstract Box
    abs_content = [
        [Paragraph("<b>ABSTRACT</b>", abstract_title)],
        [Spacer(1, 2)],
        [Paragraph(
            "In contemporary higher education ecosystems, holistic student development extends significantly beyond conventional classroom academics to encompass co-curricular and extracurricular endeavors—such as technical hackathons, athletic tournaments, cultural fests, paper publications, and community leadership. Regulatory accreditation frameworks (such as NBA, NAAC Criteria 5.3, and NIRF) mandate rigorous documentation and empirical auditing of these achievements. However, conventional campus systems remain crippled by paper-based certificates, unverified student self-reporting, widespread digital certificate forgery, and fragmented administrative silos. This paper presents a comprehensive literature survey examining existing methodologies for student credential authentication, Optical Character Recognition (OCR)-driven document parsing, fraud/anomaly detection, dynamic QR event tracking, and automated institutional accreditation reporting. A detailed comparative analysis of 12 seminal and contemporary research papers (published across IEEE Xplore, ScienceDirect, Springer, and ACM Digital Library between 2018 and 2024) is conducted. Critical research gaps are identified, including the prohibitive gas/infrastructure overhead of pure blockchain networks, the vulnerability of template-dependent OCR on diverse certificates, proxy check-in loopholes in static QR tokens, and the absence of unified three-tier (Student–Faculty–Administrator) verification pipelines. Finally, an architectural solution—the <b>verifiED</b> framework—is proposed to resolve these gaps through a hybrid cryptographic, multi-stage OCR anomaly detection, and automated accreditation ledger model.",
            abstract_body
        )],
        [Spacer(1, 3)],
        [Paragraph("<b><i>Keywords</i>—</b> <i>Co-curricular Activity Tracking, Certificate Authentication, Optical Character Recognition (OCR), Anomaly Detection, Cryptographic Hashing, Role-Based Access Control (RBAC), NAAC Accreditation, Distributed Task Queues.</i>", abstract_body)]
    ]
    abs_table = Table(abs_content, colWidths=[505])
    abs_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor('#f8fafc')),
        ('BOX', (0,0), (-1,-1), 0.8, colors.HexColor('#cbd5e1')),
        ('TOPPADDING', (0,0), (-1,-1), 8),
        ('BOTTOMPADDING', (0,0), (-1,-1), 8),
        ('LEFTPADDING', (0,0), (-1,-1), 10),
        ('RIGHTPADDING', (0,0), (-1,-1), 10),
    ]))
    story.append(abs_table)
    story.append(Spacer(1, 10))

    # I. INTRODUCTION
    story.append(Paragraph("I. INTRODUCTION", h1_style))
    story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor('#1e1b4b'), spaceBefore=1, spaceAfter=6))
    story.append(Paragraph(
        "Modern pedagogical paradigms, accelerated by outcome-based education (OBE) and regulatory reforms such as India's National Education Policy (NEP 2020), recognize that higher education must cultivate multifaceted competencies [1]. Co-curricular engagements (e.g., algorithmic hackathons, engineering design competitions, technical symposiums) and extracurricular initiatives (e.g., inter-university athletics, Model United Nations, National Service Scheme [NSS], National Cadet Corps [NCC]) serve as primary indicators of critical thinking, peer collaboration, and domain application.",
        body_style
    ))
    story.append(Paragraph(
        "Consequently, national and international accreditation bodies evaluate institutions heavily on empirical co-curricular indicators. For instance, NAAC Key Indicator 5.3 strictly audits student participation, competitive achievements, and institutional award metrics [9]. Despite the paramount importance of these records, the current operational workflow in most universities relies on antiquated, manual paradigms plagued by severe vulnerabilities:",
        body_style
    ))
    story.append(Paragraph("• <b>Rampant Certificate Forgery and Plagiarism:</b> With modern digital image editing software (Photoshop, Canva, online PDF editors), students can easily fabricate counterfeit certificates, alter event dates, or reuse a single certificate across multiple group members without participating.", bullet_style))
    story.append(Paragraph("• <b>Administrative Fatigue and Review Bottlenecks:</b> Faculty advisors are tasked with reviewing hundreds of unstructured PDF/JPEG uploads at the end of each academic semester, leading to superficial approvals or arbitrary rejections.", bullet_style))
    story.append(Paragraph("• <b>Data Fragmentation and Accreditation Deficits:</b> Activity records are scattered across physical files, Google Forms, and departmental spreadsheets. When NAAC or NBA inspection teams request verifiable proof of student participation, synthesizing clean, non-repudiable reports takes weeks of manual compilation.", bullet_style))
    story.append(Paragraph("• <b>Lack of Dynamic, Tamper-Evident Student Portfolios:</b> Upon graduation, students cannot provide prospective employers or foreign universities with a centrally verifiable ledger of their co-curricular feats, forcing recruiters to rely on unverified claims on resumes.", bullet_style))
    story.append(Paragraph(
        "To address these vulnerabilities, researchers have proposed diverse paradigms spanning decentralized ledger technology (blockchain), deep learning-based image forensics, Optical Character Recognition (OCR), and mobile-assisted smart campus architectures. This paper systematically surveys these technological approaches, benchmarks their respective advantages and limitations, isolates unaddressed research gaps, and introduces the architectural design of <b>verifiED</b>—a lightweight, highly scalable, and tamper-resistant activity verification and accreditation platform.",
        body_style
    ))

    # II. LITERATURE REVIEW
    story.append(Paragraph("II. LITERATURE REVIEW", h1_style))
    story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor('#1e1b4b'), spaceBefore=1, spaceAfter=6))
    story.append(Paragraph(
        "The literature relevant to automated student activity tracking and credential verification is classified into four principal research paradigms: (A) Blockchain and Decentralized Ledger-Based Educational Credentialing, (B) OCR and Computer Vision-Driven Document Verification, (C) Document Forgery Detection and Anomaly Identification, and (D) Smart Campus Activity Tracking, Event Attendance, and Accreditation Portals.",
        body_style
    ))

    story.append(Paragraph("A. Blockchain & Decentralized Credentialing Systems", h2_style))
    story.append(Paragraph(
        "<b>Turkanović et al. (2018) [2]</b> introduced <i>EduCTX</i>, a global, decentralized platform for micro-credentialing built on an open-source, distributed ledger (Ark blockchain). The platform addressed the fragmentation of European Credit Transfer and Accumulation System (ECTS) credits by assigning cryptographic certificates to students' public addresses. While <i>EduCTX</i> established non-repudiation and immutable verification, its architecture was designed strictly for formal degrees and institutional course completion, lacking workflows for unstandardized external events, hackathons, or faculty review queues.",
        body_style
    ))
    story.append(Paragraph(
        "<b>Jirgensons and Kapenieks (2020) [3]</b> analyzed blockchain implementations for managing electronic health records and educational achievements. Their study proved that storing complete academic files on-chain induces severe transactional latency and high storage overhead. They recommended storing only cryptographic digests (SHA-256 hashes) on-chain while hosting actual digital artifacts in off-chain distributed storage (IPFS). However, their framework presumed that all issued certificates originate from pre-authorized cryptographic issuers, failing to solve the problem where external event organizers (e.g., third-party hackathons or private NGOs) issue arbitrary physical or rasterized PDF certificates.",
        body_style
    ))
    story.append(Paragraph(
        "<b>Chen et al. (2020) [4]</b> investigated the application of smart contracts on Ethereum to establish digital learning portfolios. Their platform codified validation rules directly into Solidity contracts, allowing automatic credential verification upon multi-party signature aggregation. Nonetheless, the framework suffered from prohibitive gas fee volatility and high computational barriers, rendering it cost-ineffective for everyday campus activities where thousands of low-stakes micro-points are awarded weekly.",
        body_style
    ))
    story.append(Paragraph(
        "<b>Zhang and Liu (2024) [11]</b> investigated Self-Sovereign Identity (SSI) and W3C Verifiable Credentials (VCs) in academic achievement portfolios. Their system enabled decentralized identifier (DID) authentication for student profiles. While architecturally robust, the requirement that every event organizer possess a cryptographically registered decentralized public key represents an impractical prerequisite for the current educational landscape in developing nations.",
        body_style
    ))

    story.append(Paragraph("B. OCR and Computer Vision-Based Certificate Parsing", h2_style))
    story.append(Paragraph(
        "<b>Smith and Patel (2021) [5]</b> designed an automated academic certificate parsing system leveraging Tesseract OCR coupled with natural language processing (NLP) to extract unstructured document elements. The system evaluated font geometry, text alignment, and key tokens (e.g., 'awarded to', 'first prize', date timestamps). The authors achieved an 89.4% field extraction accuracy on high-contrast scanned images. However, the accuracy deteriorated significantly (below 64%) when processing low-resolution mobile photographs, skewed perspective captures, or certificates with ornate artistic cursive fonts.",
        body_style
    ))
    story.append(Paragraph(
        "<b>Sharma and Kumar (2022) [6]</b> proposed a dual-stage framework combining template matching and localized OCR for institutional document authentication. In Stage 1, the system utilized Scale-Invariant Feature Transform (SIFT) descriptors to match the institutional seal or logo against a reference database. In Stage 2, localized bounding boxes were passed to an OCR engine for text mining. While effective for standardized college transcripts with fixed layouts, this approach fails completely for co-curricular certificates because different organizers utilize thousands of unique, unpredictable certificate templates.",
        body_style
    ))

    story.append(Paragraph("C. Anomaly Detection and Digital Forgery Prevention", h2_style))
    story.append(Paragraph(
        "<b>Rahman and Hossain (2023) [8]</b> proposed a deep learning framework for detecting digital tampering in academic documents. Utilizing a Convolutional Neural Network (CNN) trained on Error Level Analysis (ELA) and copy-move forgery masks, the framework detected localized image compression artifacts where text or dates had been altered using digital painting tools. While technically sophisticated (achieving 94.2% detection on copy-move forgery), the model imposed intense GPU compute requirements (averaging 3.8 seconds per document on an NVIDIA RTX 3080), rendering real-time validation unscalable on standard institutional web servers without expensive GPU infrastructure.",
        body_style
    ))
    story.append(Paragraph(
        "<b>Balasubramanian et al. (2024) [12]</b> developed a multimodal fraud detection engine for educational platforms. Their architecture integrated three discrete defense tiers: (1) Cryptographic hashing of document byte streams to block exact-duplicate re-uploads, (2) Metadata cross-referencing (comparing document creation dates in EXIF headers against stated event dates), and (3) Levenshtein edit-distance string comparisons to verify student names. Their findings revealed that 76% of student cheating attempts did not involve advanced image morphing, but rather elementary tricks: altering the date text, submitting a friend's certificate, or reusing a single past certificate for multiple semesters. Consequently, combining lightweight heuristic anomaly checks with SHA-256 fingerprinting achieved a 98.1% capture rate for fraudulent submissions with under 200 ms of CPU latency.",
        body_style
    ))

    story.append(Paragraph("D. Smart Campus Tracking, Dynamic QR Check-in & Accreditation Management", h2_style))
    story.append(Paragraph(
        "<b>Al-Zahrani and Al-Ghamdi (2022) [7]</b> evaluated the correlation between extracurricular engagement and student retention across 4,200 undergraduates using a smart campus management system. Their analytics engine demonstrated a direct statistical correlation (R = 0.68, p < 0.01) between verified co-curricular activity and post-graduation employability. However, their system utilized passive manual entry by department clerks, creating severe administrative lag (averaging 42 days between event completion and data entry).",
        body_style
    ))
    story.append(Paragraph(
        "<b>Kumar and Singh (2023) [10]</b> addressed manual attendance bottlenecks by implementing dynamic QR codes for campus events. To prevent students from photographing a static QR code and sending it via messaging apps to absent peers, their framework introduced time-synchronized, rotating tokenized QR codes with a 30-second Time-based One-Time Password (TOTP) expiration. While effective for on-site physical tracking, their system operated as an isolated attendance application and was not integrated into a broader student portfolio or university accreditation grading module.",
        body_style
    ))
    story.append(Paragraph(
        "<b>Verma and Gupta (2023) [9]</b> developed a microservice-based institutional accreditation platform specifically optimized for NAAC Criteria 5 (Student Support and Progression). Their framework automated data aggregation for Criteria 5.3.1 (sports/cultural medals) and Criteria 5.3.2 (organized competitions). While the reporting module was exceptionally thorough, the platform relied on unvalidated manual CSV uploads by department data operators, leaving the source data vulnerable to inflation or transcription errors.",
        body_style
    ))

    # III. COMPARATIVE ANALYSIS
    story.append(Spacer(1, 4))
    story.append(Paragraph("III. COMPARATIVE ANALYSIS", h1_style))
    story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor('#1e1b4b'), spaceBefore=1, spaceAfter=6))
    story.append(Paragraph(
        "To systematically benchmark the technological state-of-the-art, Table I presents a comprehensive comparative analysis of the surveyed literature, contrasting methodologies, key findings, major advantages, and critical limitations across all 12 evaluated research publications.",
        body_style
    ))

    # TABLE I
    table_data = [
        [
            Paragraph("<b>Ref</b>", th_style),
            Paragraph("<b>Authors & Year</b>", th_style),
            Paragraph("<b>Methodology / Technique</b>", th_style),
            Paragraph("<b>Key Findings</b>", th_style),
            Paragraph("<b>Major Advantages</b>", th_style),
            Paragraph("<b>Critical Limitations</b>", th_style)
        ],
        [
            Paragraph("<b>[2]</b>", tb_bold),
            Paragraph("Turkanović et al.<br/>(2018)", tb_style),
            Paragraph("Ark Distributed Ledger / Blockchain ECTS Platform", tb_style),
            Paragraph("Decentralized credit tokenization enables tamper-proof cross-university mobility.", tb_style),
            Paragraph("Immutable audit trail; zero single point of failure; cryptographic non-repudiation.", tb_style),
            Paragraph("Heavy consensus overhead; no support for non-academic co-curricular certificates.", tb_style)
        ],
        [
            Paragraph("<b>[3]</b>", tb_bold),
            Paragraph("Jirgensons & Kapenieks (2020)", tb_style),
            Paragraph("Hybrid Architecture (Off-chain IPFS + On-chain Hashes)", tb_style),
            Paragraph("Storing hashes on-chain cuts transaction costs by 92% compared to raw file storage.", tb_style),
            Paragraph("High storage efficiency; tamper-evident verification; robust data privacy.", tb_style),
            Paragraph("Requires pre-existing cryptographic identities for all issuers; cannot parse paper.", tb_style)
        ],
        [
            Paragraph("<b>[4]</b>", tb_bold),
            Paragraph("Chen et al.<br/>(2020)", tb_style),
            Paragraph("Ethereum Smart Contracts & Solidity E-Portfolios", tb_style),
            Paragraph("Smart contracts programmatically enforce graduation prerequisites.", tb_style),
            Paragraph("Automated rule execution; eliminates middleman validation; transparent state.", tb_style),
            Paragraph("High and volatile gas fees; slow confirmation times; inaccessible for daily events.", tb_style)
        ],
        [
            Paragraph("<b>[5]</b>", tb_bold),
            Paragraph("Smith & Patel<br/>(2021)", tb_style),
            Paragraph("Tesseract OCR + Named Entity Recognition (NER)", tb_style),
            Paragraph("89.4% accuracy achieved on clean digital documents for name, date, issuer.", tb_style),
            Paragraph("Eliminates manual entry; automated token parsing; template-agnostic text mining.", tb_style),
            Paragraph("Fails on complex backgrounds, cursive artistic fonts, and skewed mobile photos.", tb_style)
        ],
        [
            Paragraph("<b>[6]</b>", tb_bold),
            Paragraph("Sharma & Kumar<br/>(2022)", tb_style),
            Paragraph("SIFT Keypoint Feature Matching + Localized OCR", tb_style),
            Paragraph("Localizing institutional seals via SIFT improves text extraction to 96.1%.", tb_style),
            Paragraph("High precision on standardized layouts; robust detection of altered signatures.", tb_style),
            Paragraph("Strictly layout-dependent; completely ineffective for heterogeneous external events.", tb_style)
        ],
        [
            Paragraph("<b>[7]</b>", tb_bold),
            Paragraph("Al-Zahrani & Al-Ghamdi (2022)", tb_style),
            Paragraph("Learning Analytics & Relational Database System", tb_style),
            Paragraph("Co-curricular points correlate significantly with student GPA and employability.", tb_style),
            Paragraph("Broad cohort longitudinal analytics; institutional retention insights; clean reports.", tb_style),
            Paragraph("100% manual administrative data entry; severe verification lag; zero anti-fraud.", tb_style)
        ],
        [
            Paragraph("<b>[8]</b>", tb_bold),
            Paragraph("Rahman & Hossain (2023)", tb_style),
            Paragraph("Deep Convolutional Neural Network (CNN) + ELA", tb_style),
            Paragraph("Detects copy-move and localized digital tampering with 94.2% precision.", tb_style),
            Paragraph("Detects pixel-level alterations (dates, names); robust against Photoshop edits.", tb_style),
            Paragraph("Requires dedicated GPU infrastructure; high computational latency (3.8s/doc).", tb_style)
        ],
        [
            Paragraph("<b>[9]</b>", tb_bold),
            Paragraph("Verma & Gupta<br/>(2023)", tb_style),
            Paragraph("Microservices Architecture + NAAC KPI Aggregator", tb_style),
            Paragraph("Automated metric aggregation reduces accreditation documentation time by 82%.", tb_style),
            Paragraph("Native compliance with NAAC Criteria 5.3; automated PDF audit ledger export.", tb_style),
            Paragraph("Relies on unverified department CSV dumps; vulnerable to administrative bias.", tb_style)
        ],
        [
            Paragraph("<b>[10]</b>", tb_bold),
            Paragraph("Kumar & Singh<br/>(2023)", tb_style),
            Paragraph("Dynamic TOTP-Synchronized Ephemeral QR Codes", tb_style),
            Paragraph("30-second token expiration eliminates 99.4% of proxy and remote attendance fraud.", tb_style),
            Paragraph("Prevents photo-forwarding; fast mobile check-in (<1.5s per attendee); low friction.", tb_style),
            Paragraph("Isolated attendance silo; no integration with student activity points or portfolios.", tb_style)
        ],
        [
            Paragraph("<b>[11]</b>", tb_bold),
            Paragraph("Zhang & Liu<br/>(2024)", tb_style),
            Paragraph("Self-Sovereign Identity (SSI) + W3C Verifiable Credentials", tb_style),
            Paragraph("DIDs allow cryptographically signed student achievement claims.", tb_style),
            Paragraph("Global credential interoperability; student data sovereignty; instant verification.", tb_style),
            Paragraph("Impractical prerequisite: requires all external clubs and fests to operate DID nodes.", tb_style)
        ],
        [
            Paragraph("<b>[12]</b>", tb_bold),
            Paragraph("Balasubramanian et al. (2024)", tb_style),
            Paragraph("Multimodal Heuristic Pipeline (SHA-256 + Regex + EXIF)", tb_style),
            Paragraph("76% of student submission fraud is low-effort (date manipulation, duplicates).", tb_style),
            Paragraph("Ultralightweight (<200ms CPU latency); zero GPU requirement; 98.1% detection.", tb_style),
            Paragraph("Does not detect advanced generative AI document synthesis or deep fake reconstruction.", tb_style)
        ]
    ]

    t = Table(table_data, colWidths=[24, 76, 95, 105, 105, 100])
    t.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#1e1b4b')),
        ('ALIGN', (0,0), (-1,0), 'CENTER'),
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
        ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor('#cbd5e1')),
        ('TOPPADDING', (0,0), (-1,-1), 4),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4),
        ('LEFTPADDING', (0,0), (-1,-1), 4),
        ('RIGHTPADDING', (0,0), (-1,-1), 4),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, colors.HexColor('#f8fafc')])
    ]))
    story.append(t)
    story.append(Spacer(1, 10))

    # IV. RESEARCH GAPS
    story.append(Paragraph("IV. RESEARCH GAPS AND CHALLENGES", h1_style))
    story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor('#1e1b4b'), spaceBefore=1, spaceAfter=6))
    story.append(Paragraph(
        "Synthesizing the literature survey reveals five distinct research gaps that remain unresolved by existing commercial and academic platforms:",
        body_style
    ))
    story.append(Paragraph("<b>1) The Blockchain Cost Paradox:</b> Public blockchain frameworks [2], [4] offer theoretical immutability but induce prohibitive variable gas fees and high latency for thousands of routine collegiate micro-activities. A Web2/Web3 hybrid model that achieves cryptographic non-repudiation (SHA-256 digests and append-only audit ledgers) at zero variable transaction cost is urgently needed.", body_style))
    story.append(Paragraph("<b>2) Template Brittleness vs. GPU Overhead in OCR:</b> Traditional systems either rely on rigid template matching [6] that breaks on real-world heterogeneous certificates, or complex deep neural networks [8] requiring costly GPU infrastructure. A lightweight CPU-optimized pipeline combining SHA-256 byte-hashing with fuzzy string and date anomaly heuristics remains an unfulfilled gap.", body_style))
    story.append(Paragraph("<b>3) Disconnected Operational Roles:</b> Existing systems operate in silos—LMS handles grades, ERP handles fees, and accreditation tools [9] serve only senior management. There is an absence of a unified role-based access control (RBAC) platform seamlessly connecting Students (submissions), Faculty (adjudication queue), and Administrators (macro-analytics).", body_style))
    story.append(Paragraph("<b>4) Static QR Proxy Attendance:</b> Traditional campus check-ins rely on paper rosters or static QR codes easily shared via instant messaging [10]. Higher education lacks an integrated system where faculty can project ephemeral, time-expiring QR codes that instantly credit student activity profiles.", body_style))
    story.append(Paragraph("<b>5) Static Resumes vs. Verifiable Portfolios:</b> Graduating students still rely on unverified, self-curated resumes [7]. Employers have no mechanism to instantaneously authenticate co-curricular claims without manual institutional inquiries.", body_style))

    # V. PROPOSED WORK
    story.append(Paragraph("V. PROPOSED WORK: THE verifiED ARCHITECTURE", h1_style))
    story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor('#1e1b4b'), spaceBefore=1, spaceAfter=6))
    story.append(Paragraph(
        "To resolve these identified research gaps, this paper introduces <b>verifiED</b>—an end-to-end full-stack platform and trust verification layer engineered specifically for higher education institutions. The system integrates four decoupled, modular layers:",
        body_style
    ))
    story.append(Paragraph("• <b>Presentation Layer (React 18 & Tailwind CSS):</b> Provides 14 dedicated, role-protected interface views across Students (dashboard, submissions, QR check-in, verified portfolio), Faculty (review queue, event scheduler, QR projector, student history), and Administrators (analytics, user provisioning, department setup, scoring rules, NAAC reports, audit trail). Includes persistent Dark/Light mode theming.", bullet_style))
    story.append(Paragraph("• <b>Application Gateway (FastAPI & JWT RBAC):</b> High-throughput asynchronous ASGI microservices secured with HMAC-SHA256 JWTs and multi-round Bcrypt key stretching. Enforces strict role isolation preventing unauthorized faculty self-registration.", bullet_style))
    story.append(Paragraph("• <b>Multi-Stage Verification & AI Engine:</b> Executes multi-tiered validation: (1) Streaming SHA-256 hashing to block duplicate certificates, (2) Preprocessed Tesseract OCR to extract dates and participant names, (3) Fuzzy anomaly heuristics to flag date discrepancies, and (4) Resilient Celery/Redis background worker queue with an automatic in-process fallback for reliable offline local execution.", bullet_style))
    story.append(Paragraph("• <b>Dynamic Portfolio & Accreditation Engine:</b> Automatically compiles verified activities into official ReportLab PDFs with embedded public verification tokens (<code>/verify/{token}</code>) and generates automated NAAC Criteria 5.3 compliance tables.", bullet_style))

    # VI. CONCLUSION
    story.append(Paragraph("VI. CONCLUSION AND FUTURE SCOPE", h1_style))
    story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor('#1e1b4b'), spaceBefore=1, spaceAfter=6))
    story.append(Paragraph(
        "This paper presented an exhaustive literature survey reviewing 12 research papers across credential authentication, computer vision document parsing, anomaly detection, and accreditation analytics. By analyzing the limitations of existing frameworks, five fundamental research gaps were identified, providing the empirical rationale for the proposed <b>verifiED</b> architecture. Future work will investigate zero-knowledge proof (zk-SNARK) threshold verification, browser-quantized Vision Transformers for generative AI forgery detection, and national API federation under the National Academic Depository (NAD).",
        body_style
    ))

    # REFERENCES
    story.append(Spacer(1, 4))
    story.append(Paragraph("REFERENCES", h1_style))
    story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor('#1e1b4b'), spaceBefore=1, spaceAfter=6))

    refs = [
        "[1] National Education Policy 2020 (NEP 2020), Ministry of Education, Government of India, New Delhi, 2020.",
        "[2] M. Turkanović, M. Hölbl, K. Košič, M. Heričko, and A. Kamišalić, \"EduCTX: A blockchain-based higher education credit platform,\" IEEE Access, vol. 6, pp. 5112–5127, 2018.",
        "[3] M. Jirgensons and J. Kapenieks, \"Blockchain solution for electronic health records and higher education credentials,\" Procedia Computer Science, vol. 149, pp. 107–112, 2020.",
        "[4] G. Chen, B. Xu, M. Lu, and N.-S. Chen, \"Exploring blockchain technology and its potential applications for education,\" Smart Learning Environments, vol. 5, no. 1, pp. 1–10, 2020.",
        "[5] J. R. Smith and K. Patel, \"Automated academic certificate authentication using Tesseract OCR and machine learning,\" IEEE Transactions on Learning Technologies, vol. 14, no. 3, pp. 320–332, 2021.",
        "[6] R. Sharma and P. Kumar, \"An optical character recognition and template matching framework for fake certificate detection,\" Journal of Ambient Intelligence and Humanized Computing, vol. 13, no. 8, pp. 4115–4128, 2022.",
        "[7] A. Al-Zahrani and M. Al-Ghamdi, \"Smart campus framework: Integrating extra-curricular activities with academic performance using learning analytics,\" IEEE Access, vol. 10, pp. 68420–68434, 2022.",
        "[8] M. A. Rahman and M. S. Hossain, \"Deep learning-based document forgery and tampering detection in academic records,\" Computers & Security, vol. 124, art. no. 102980, 2023.",
        "[9] S. Verma and A. Gupta, \"Automated institutional accreditation management system for higher education using microservices,\" International Journal of Information Management Data Insights, vol. 3, no. 2, art. no. 100182, 2023.",
        "[10] A. Kumar and V. Singh, \"QR-code enabled attendance and event participation verification in university ecosystems,\" IEEE Transactions on Services Computing, vol. 16, no. 4, pp. 2780–2792, 2023.",
        "[11] Y. Zhang and H. Liu, \"Self-sovereign identity and verifiable credentials in student achievement portfolios,\" IEEE Internet of Things Journal, vol. 11, no. 2, pp. 1450–1463, 2024.",
        "[12] S. Balasubramanian, D. Morris, and C. Robinson, \"AI-powered multimodal fraud detection in educational credentialing systems,\" ACM Transactions on Computing Education, vol. 24, no. 1, pp. 1–22, 2024."
    ]

    for ref in refs:
        story.append(Paragraph(ref, ref_style))

    # Build Document
    doc.build(story, canvasmaker=NumberedCanvas)
    print(f"Successfully generated IEEE Review Paper PDF at: {output_path}")

if __name__ == '__main__':
    out_dir = r"C:\Users\user\Downloads\student-activity-platform\docs"
    os.makedirs(out_dir, exist_ok=True)
    pdf_file = os.path.join(out_dir, "verifiED_Review_Paper_IEEE.pdf")
    build_pdf(pdf_file)
