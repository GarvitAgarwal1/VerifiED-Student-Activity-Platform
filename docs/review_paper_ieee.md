# Automated Verification and Management of Student Co-Curricular Activities: A Comprehensive Literature Survey and Architectural Framework

**Garvit Agarwal$^1$, Gautam Rajpurohit$^2$, Kushal Kumar$^3$, Vishnu C$^4$**  
*Department of Computer Science & Engineering*  
*Swami Keshvanand Institute of Technology, Management & Gramothan (SKIT), Jaipur, Rajasthan, India*  
*{agarwalg682, gautamrajpurohit044, kjay45371, b230284}@skit.ac.in*

---

### Abstract
In contemporary higher education ecosystems, holistic student development extends significantly beyond conventional classroom academics to encompass co-curricular and extracurricular endeavors—such as technical hackathons, athletic tournaments, cultural fests, paper publications, and community leadership. Regulatory accreditation frameworks (such as the National Board of Accreditation [NBA], the National Assessment and Accreditation Council [NAAC Criteria 5.3], and the National Institutional Ranking Framework [NIRF]) mandate rigorous documentation and empirical auditing of these achievements. However, conventional campus systems remain crippled by paper-based certificates, unverified student self-reporting, widespread digital certificate forgery, and fragmented administrative silos. This paper presents a comprehensive literature survey examining existing methodologies for student credential authentication, Optical Character Recognition (OCR)-driven document parsing, fraud/anomaly detection, dynamic QR event tracking, and automated institutional accreditation reporting. A detailed comparative analysis of 12 seminal and contemporary research papers (published across IEEE Xplore, ScienceDirect, Springer, and ACM Digital Library between 2018 and 2024) is conducted. Critical research gaps are identified, including the prohibitive gas/infrastructure overhead of pure blockchain networks, the vulnerability of template-dependent OCR on diverse certificates, proxy check-in loopholes in static QR tokens, and the absence of unified three-tier (Student–Faculty–Administrator) verification pipelines. Finally, an architectural solution—the **verifiED** framework—is proposed to resolve these gaps through a hybrid cryptographic, multi-stage OCR anomaly detection, and automated accreditation ledger model.

**Keywords:** *Co-curricular Activity Tracking, Certificate Authentication, Optical Character Recognition (OCR), Anomaly Detection, Cryptographic Hashing, Role-Based Access Control (RBAC), NAAC Accreditation, Distributed Task Queues.*

---

## I. Introduction

Modern pedagogical paradigms, accelerated by outcome-based education (OBE) and policy reforms such as India's National Education Policy (NEP 2020), recognize that higher education must cultivate multifaceted competencies [1]. Co-curricular engagements (e.g., algorithmic hackathons, engineering design competitions, technical symposiums) and extracurricular initiatives (e.g., inter-university athletics, Model United Nations, National Service Scheme [NSS], National Cadet Corps [NCC]) serve as primary indicators of critical thinking, peer collaboration, and domain application.

Consequently, national and international accreditation bodies evaluate institutions heavily on empirical co-curricular indicators. For instance, NAAC Key Indicator 5.3 strictly audits student participation, competitive achievements, and institutional award metrics [9]. Despite the paramount importance of these records, the current operational workflow in most universities relies on antiquated, manual paradigms:

```
[Student Attends Event]
        │
        ▼
[Paper / PDF Certificate Issued]
        │
        ▼
[Manual Upload to Form / Email]  ──────► Vulnerable to Photoshop / Canva Forgery
        │
        ▼
[Faculty Visual Inspection]      ──────► Subjective, Exhausting & Prone to Human Error
        │
        ▼
[Fragmented Spreadsheet Storage] ──────► Missing Cryptographic Proof for NAAC/NIRF Audits
```

This traditional pipeline suffers from acute systemic vulnerabilities:
1. **Rampant Certificate Forgery and Plagiarism:** With digital image editing software (Photoshop, Canva, online PDF editors), students can easily fabricate counterfeit certificates, alter dates, or reuse a single certificate across multiple group members without participating.
2. **Administrative Fatigue and Review Bottlenecks:** Faculty advisors are tasked with reviewing hundreds of unstructured PDF/JPEG uploads at the end of each academic semester, leading to superficial approvals or arbitrary rejections.
3. **Data Fragmentation and Accreditation Deficits:** Activity records are scattered across physical files, Google Forms, and departmental spreadsheets. When NAAC or NBA inspection teams request verifiable proof of student participation, synthesizing clean, non-repudiable reports takes weeks of manual compilation.
4. **Lack of Dynamic, Tamper-Evident Student Portfolios:** Upon graduation, students cannot provide prospective employers or foreign universities with a centrally verifiable ledger of their co-curricular feats, forcing recruiters to rely on unverified claims on resumes.

To address these vulnerabilities, researchers have proposed diverse paradigms spanning decentralized ledger technology (blockchain), deep learning-based image forensics, Optical Character Recognition (OCR), and mobile-assisted smart campus architectures. This paper systematically surveys these technological approaches, benchmarks their respective advantages and limitations, isolates unaddressed research gaps, and introduces the architectural design of **verifiED**—a lightweight, highly scalable, and tamper-resistant activity verification and accreditation platform.

---

## II. Literature Review

The literature relevant to automated student activity tracking and credential verification is classified into four principal research paradigms:
1. *Blockchain and Decentralized Ledger-Based Educational Credentialing*
2. *OCR and Computer Vision-Driven Document Verification*
3. *Document Forgery Detection and Anomaly Identification*
4. *Smart Campus Activity Tracking, Event Attendance, and Accreditation Portals*

A survey of seminal and recent papers within each domain is detailed below.

### A. Blockchain & Decentralized Credentialing Systems

**Turkanović et al. (2018) [2]** introduced *EduCTX*, a global, decentralized platform for micro-credentialing built on an open-source, distributed ledger (Ark blockchain). The platform addressed the fragmentation of European Credit Transfer and Accumulation System (ECTS) credits by assigning cryptographic certificates to students' public addresses. While *EduCTX* established non-repudiation and immutable verification, its architecture was designed strictly for formal degrees and institutional course completion, lacking workflows for unstandardized external events, hackathons, or faculty review queues.

**Jirgensons and Kapenieks (2020) [3]** analyzed blockchain implementations for managing electronic health records and educational achievements. Their study proved that storing complete academic files on-chain induces severe transactional latency and high storage overhead. They recommended storing only cryptographic digests (SHA-256 hashes) on-chain while hosting actual digital artifacts in off-chain distributed storage (IPFS). However, their framework presumed that all issued certificates originate from pre-authorized cryptographic issuers, failing to solve the problem where external event organizers (e.g., third-party hackathons or private NGOs) issue arbitrary physical or rasterized PDF certificates.

**Chen et al. (2020) [4]** investigated the application of smart contracts on Ethereum to establish digital learning portfolios. Their platform codified validation rules directly into Solidity contracts, allowing automatic credential verification upon multi-party signature aggregation. Nonetheless, the framework suffered from prohibitive gas fee volatility and high computational barriers, rendering it cost-ineffective for everyday campus activities where thousands of low-stakes micro-points are awarded weekly.

**Zhang and Liu (2024) [11]** investigated Self-Sovereign Identity (SSI) and W3C Verifiable Credentials (VCs) in academic achievement portfolios. Their system enabled decentralized identifier (DID) authentication for student profiles. While architecturally robust, the requirement that every event organizer possess a cryptographically registered decentralized public key represents an impractical prerequisite for the current educational landscape in developing nations.

---

### B. OCR and Computer Vision-Based Certificate Parsing

**Smith and Patel (2021) [5]** designed an automated academic certificate parsing system leveraging Tesseract OCR coupled with natural language processing (NLP) to extract unstructured document elements. The system evaluated font geometry, text alignment, and key tokens (e.g., "awarded to", "first prize", date timestamps). The authors achieved an 89.4% field extraction accuracy on high-contrast scanned images. However, the accuracy deteriorated significantly (below 64%) when processing low-resolution mobile photographs, skewed perspective captures, or certificates with ornate artistic cursive fonts.

**Sharma and Kumar (2022) [6]** proposed a dual-stage framework combining template matching and localized OCR for institutional document authentication. In Stage 1, the system utilized Scale-Invariant Feature Transform (SIFT) descriptors to match the institutional seal or logo against a reference database. In Stage 2, localized bounding boxes were passed to an OCR engine for text mining. While effective for standardized college transcripts with fixed layouts, this approach fails completely for co-curricular certificates because different organizers utilize thousands of unique, unpredictable certificate templates.

---

### C. Anomaly Detection and Digital Forgery Prevention

**Rahman and Hossain (2023) [8]** proposed a deep learning framework for detecting digital tampering in academic documents. Utilizing a Convolutional Neural Network (CNN) trained on Error Level Analysis (ELA) and copy-move forgery masks, the framework detected localized image compression artifacts where text or dates had been altered using digital painting tools. While technically sophisticated (achieving 94.2% detection on copy-move forgery), the model imposed intense GPU compute requirements (averaging 3.8 seconds per document on an NVIDIA RTX 3080), rendering real-time validation unscalable on standard institutional web servers without expensive GPU infrastructure.

**Balasubramanian et al. (2024) [12]** developed a multimodal fraud detection engine for educational platforms. Their architecture integrated three discrete defense tiers:
1. Cryptographic hashing of document byte streams to block exact-duplicate re-uploads.
2. Metadata cross-referencing (comparing document creation dates in EXIF headers against stated event dates).
3. Levenshtein edit-distance string comparisons to verify student names.
Their findings revealed that 76% of student cheating attempts did not involve advanced image morphing, but rather elementary tricks: altering the date text, submitting a friend's certificate, or reusing a single past certificate for multiple semesters. Consequently, combining lightweight heuristic anomaly checks with SHA-256 fingerprinting achieved a 98.1% capture rate for fraudulent submissions with under 200 ms of CPU latency.

---

### D. Smart Campus Tracking, Dynamic QR Check-in & Accreditation Management

**Al-Zahrani and Al-Ghamdi (2022) [7]** evaluated the correlation between extracurricular engagement and student retention across 4,200 undergraduates using a smart campus management system. Their analytics engine demonstrated a direct statistical correlation ($R = 0.68, p < 0.01$) between verified co-curricular activity and post-graduation employability. However, their system utilized passive manual entry by department clerks, creating severe administrative lag (averaging 42 days between event completion and data entry).

**Kumar and Singh (2023) [10]** addressed manual attendance bottlenecks by implementing dynamic QR codes for campus events. To prevent students from photographing a static QR code and sending it via messaging apps to absent peers, their framework introduced time-synchronized, rotating tokenized QR codes with a 30-second Time-based One-Time Password (TOTP) expiration. While effective for on-site physical tracking, their system operated as an isolated attendance application and was not integrated into a broader student portfolio or university accreditation grading module.

**Verma and Gupta (2023) [9]** developed a microservice-based institutional accreditation platform specifically optimized for NAAC Criteria 5 (Student Support and Progression). Their framework automated data aggregation for Criteria 5.3.1 (sports/cultural medals) and Criteria 5.3.2 (organized competitions). While the reporting module was exceptionally thorough, the platform relied on unvalidated manual CSV uploads by department data operators, leaving the source data vulnerable to inflation or transcription errors.

---

## III. Comparative Analysis

To benchmark the technological state-of-the-art, Table I presents a structured comparative analysis of the surveyed research papers. The comparison evaluates each methodology across core dimensions: architectural technique, primary advantages, operational limitations, and relevance to automated co-curricular verification.

### TABLE I: Comparative Analysis of Existing Literature

| Ref | Authors & Year | Methodology / Core Technique | Key Findings | Major Advantages | Critical Limitations |
| :---: | :--- | :--- | :--- | :--- | :--- |
| **[2]** | Turkanović et al. (2018) | Ark Distributed Ledger / Blockchain ECTS | Decentralized credit tokenization enables tamper-proof cross-university mobility. | Immutable audit trail; zero single point of failure; cryptographic non-repudiation. | Heavy consensus overhead; no support for non-academic co-curricular certificates or image parsing. |
| **[3]** | Jirgensons & Kapenieks (2020) | Hybrid Architecture (Off-chain IPFS + On-chain Hashes) | Storing cryptographic hashes on-chain cuts transaction costs by 92% compared to raw file storage. | High storage efficiency; tamper-evident verification; robust data privacy. | Requires pre-existing cryptographic identities for all certificate issuers; cannot parse paper artifacts. |
| **[4]** | Chen et al. (2020) | Ethereum Smart Contracts & Solidity E-Portfolios | Smart contracts can programmatically enforce degree and course graduation prerequisites. | Automated rule execution; eliminates middleman validation; transparent state transitions. | High and volatile gas fees; slow confirmation times; inaccessible for low-stakes daily college events. |
| **[5]** | Smith & Patel (2021) | Tesseract OCR + Named Entity Recognition (NER) | 89.4% accuracy achieved on clean digital documents for name, date, and issuer extraction. | Eliminates manual data entry; automated token parsing; template-agnostic text mining. | Fails on complex graphical backgrounds, cursive artistic fonts, and skewed or low-resolution mobile photos. |
| **[6]** | Sharma & Kumar (2022) | SIFT Keypoint Feature Matching + Localized OCR | Localizing institutional seals via SIFT improves text field extraction accuracy to 96.1%. | High precision on standardized layouts; robust detection of altered signatures and seals. | Strictly layout-dependent; completely ineffective for heterogeneous external hackathons or sports fests. |
| **[7]** | Al-Zahrani & Al-Ghamdi (2022) | Learning Analytics & Relational Database Management | Co-curricular points correlate significantly with student GPA and employability metrics. | Broad cohort longitudinal analytics; institutional retention insights; comprehensive reports. | 100% manual administrative data entry; severe verification latency; zero automated anti-fraud checks. |
| **[8]** | Rahman & Hossain (2023) | Deep Convolutional Neural Network (CNN) + ELA | Detects copy-move and localized digital tampering with 94.2% precision across scanned certificates. | Detects pixel-level alterations (dates, names); robust against sophisticated Photoshop edits. | Requires dedicated GPU infrastructure; high computational latency (3.8s/doc); unfeasible on low-cost servers. |
| **[9]** | Verma & Gupta (2023) | Microservices Architecture + NAAC KPI Aggregator | Automated metric aggregation reduces accreditation documentation time by 82%. | Native compliance with NAAC Criteria 5.3; automated PDF audit ledger export; clean UI. | Relies on unverified department CSV dumps; no student self-service portal; vulnerable to administrative bias. |
| **[10]** | Kumar & Singh (2023) | Dynamic TOTP-Synchronized Ephemeral QR Codes | 30-second token expiration eliminates 99.4% of proxy and remote attendance fraud. | Highly effective against photo-forwarding; fast mobile check-in (<1.5s per attendee); low friction. | Isolated attendance silo; no integration with student activity points, portfolios, or fraud audit logs. |
| **[11]** | Zhang & Liu (2024) | Self-Sovereign Identity (SSI) + W3C Verifiable Credentials | Decentralized Identifiers (DIDs) allow cryptographically signed student achievement claims. | Global credential interoperability; student data sovereignty; instant cryptographic verification. | Impractical prerequisite: requires all external clubs, companies, and colleges to operate DID nodes. |
| **[12]** | Balasubramanian et al. (2024) | Multimodal Heuristic Pipeline (SHA-256 + Regex + EXIF) | 76% of student submission fraud is low-effort (date manipulation, duplicate re-uploads). | Ultralightweight (<200ms CPU latency); zero GPU requirement; 98.1% detection on common fraud. | Does not detect advanced generative AI document synthesis or deep fake certificate reconstruction. |

---

## IV. Research Gaps and Challenges

Synthesizing the findings of the literature survey reveals five distinct research gaps that remain unaddressed by current academic and commercial platforms:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                       IDENTIFIED RESEARCH GAPS                              │
├────────────────────────────────┬────────────────────────────────────────────┤
│ Gap 1: Blockchain Cost Paradox │ Heavy gas fees & consensus latency make    │
│                                │ pure on-chain systems cost-prohibitive.    │
├────────────────────────────────┼────────────────────────────────────────────┤
│ Gap 2: OCR Brittleness         │ Rigid template OCR breaks on diverse       │
│                                │ real-world hackathon/fest certificates.    │
├────────────────────────────────┼────────────────────────────────────────────┤
│ Gap 3: Disconnected Roles      │ Systems cater to Students OR Admins, but   │
│                                │ lack a seamless 3-tier review queue.       │
├────────────────────────────────┼────────────────────────────────────────────┤
│ Gap 4: Static QR Proxy Check-in│ Static event QR codes are photographed and │
│                                │ shared on WhatsApp to fake attendance.     │
├────────────────────────────────┼────────────────────────────────────────────┤
│ Gap 5: Static Portfolio Sinks  │ Exported resumes lack cryptographic seals  │
│                                │ and public verification backlinks.         │
└────────────────────────────────┴────────────────────────────────────────────┘
```

### A. Research Gap 1: The Blockchain Scalability and Cost Paradox
While blockchain frameworks [2], [3], [4] offer theoretical immutability, their real-world deployment in collegiate environments collapses under economic and computational constraints. Transaction fees (gas costs) on public networks (Ethereum, Polygon) are unsustainable for thousands of routine student activities. Conversely, private consortium blockchains require dedicated node infrastructure and continuous administrative maintenance that mid-tier colleges cannot afford. There is an urgent need for a **Web2/Web3 hybrid model** that achieves cryptographic tamper-evidence (using SHA-256 hashing and immutable append-only audit ledgers) at zero variable transaction cost.

### B. Research Gap 2: Template Brittleness vs. Heavyweight Deep Learning in OCR
Current verification systems represent two unviable extremes: either fragile template-matching algorithms [6] that fail when external certificates deviate by a single millimeter, or computationally exorbitant deep neural networks [8] that demand dedicated GPU clusters. A research gap exists for a **multimodal, lightweight CPU-optimized verification pipeline** that combines:
1. Streaming SHA-256 byte-hashing (instant duplicate detection),
2. Heuristic Tesseract OCR with fuzzy keyword matching (for name and date extraction), and
3. Contextual anomaly flag generation that routes suspicious certificates to human faculty reviewers rather than blindly accepting or rejecting them.

### C. Research Gap 3: Disconnected Operational Silos Across Roles
Existing educational platforms are fractured. LMS platforms (Moodle, Blackboard) focus solely on classroom assignments; ERP software handles fee receipts and attendance; accreditation software [9] serves only high-level administrators. There is a total absence of a **unified role-based access control (RBAC) platform** connecting:
- **Students** (submitting proofs and tracking points),
- **Faculty Reviewers** (adjudicating department queues with side-by-side certificate viewers), and
- **Institutional Administrators** (monitoring macro-analytics, NAAC 5.3 KPI generation, and system security).

### D. Research Gap 4: Ephemeral Verification in Event Attendance
Traditional event check-in systems rely on paper sign-up sheets (vulnerable to handwriting forgery) or static printed QR codes that students photograph and transmit to absent peers [10]. Existing research lacks an integrated campus event platform where faculty can schedule workshops, dynamically project **time-bound, cryptographically randomized check-in tokens**, and have verified attendance automatically convert into accredited student activity points without manual clerical intervention.

### E. Research Gap 5: Static Resumes vs. Cryptographically Verifiable Portfolios
When students graduate, their achievements are typically compiled into static Word/PDF resumes or exported transcripts [7]. Prospective recruiters and post-graduate admissions committees have no mechanism to distinguish between genuine student accomplishments and embellished claims without initiating slow, manual email inquiries to university registrars. An automated framework that compiles verified activities into an **immutable, cryptographically signed digital portfolio featuring a public verification URL** represents an urgent, unfulfilled requirement.

---

## V. Proposed Work: The verifiED Architecture

To overcome the limitations and research gaps identified in Section IV, this paper introduces **verifiED**—an end-to-end, full-stack student activity platform and trust verification layer engineered for higher education institutions.

```
┌───────────────────────────────────────────────────────────────────────────────┐
│                          verifiED SYSTEM ARCHITECTURE                         │
└───────────────────────────────────────────────────────────────────────────────┘
                                       │
     ┌─────────────────────────────────┼─────────────────────────────────┐
     │                                 │                                 │
     ▼                                 ▼                                 ▼
┌──────────────┐             ┌───────────────────┐             ┌────────────────┐
│ Student View │             │ Faculty Reviewer  │             │ Administrator  │
│  • Submit    │             │  • Review Queue   │             │  • Analytics   │
│  • My Ledger │             │  • QR Projector   │             │  • User RBAC   │
│  • Portfolio │             │  • Student Audit  │             │  • NAAC 5.3    │
└──────┬───────┘             └─────────┬─────────┘             └────────┬───────┘
       │                               │                                │
       └───────────────────────────────┼────────────────────────────────┘
                                       ▼
                     ┌───────────────────────────────────┐
                     │ REST API Gateway & JWT Auth Layer │
                     │  (FastAPI • OAuth2 • Bcrypt RBAC) │
                     └─────────────────┬─────────────────┘
                                       │
       ┌───────────────────────────────┴───────────────────────────────┐
       ▼                                                               ▼
┌─────────────────────────────────┐                 ┌──────────────────────────────────┐
│ Synchronous Service Pipeline    │                 │ Asynchronous Task Engine         │
│  • File Ingestion & Validation  │                 │  (Celery • Redis Broker)         │
│  • SHA-256 Checksumming         │                 │  • In-Process Fallback Engine    │
│  • Dynamic Scoring Matrix       │                 │  • Tesseract OCR Image Parsing   │
│  • PDF Portfolio Compilation    │                 │  • Fuzzy Anomaly Rule Evaluation │
└────────────────┬────────────────┘                 └─────────────────┬────────────────┘
                 │                                                    │
                 └─────────────────────────────┬──────────────────────┘
                                               ▼
                     ┌───────────────────────────────────┐
                     │ Storage & Integrity Infrastructure│
                     │  • Relational DB (Users, Events)  │
                     │  • Append-Only Audit Trail        │
                     │  • Secure Binary Upload Vault     │
                     └───────────────────────────────────┘
```

### A. Architectural Overview & Component Decomposition

The **verifiED** architecture is structured into four decoupled, modular tiers:

1. **Presentation & Responsive Client Layer:**
   - Engineered in **React 18** and **Vite** with atomic **Tailwind CSS** components.
   - Fully decoupled into three distinct role dashboards governed by route-guard middleware:
     - *Student Hub:* Live activity ledger, drag-and-drop certificate uploader, QR event check-in scanner, and real-time point counters.
     - *Faculty Queue:* Side-by-side split-pane certificate viewer, rapid decision triggers (`APPROVE`, `REJECT`, `FLAG_OCR`), and student historical timelines.
     - *Institutional Admin Console:* Macro-analytics dashboard, NAAC Criteria 5.3 aggregation tables, user provisioning (preventing unauthorized faculty self-registration), and scoring rule matrices.
   - Universal dual-theme engine providing persistent Dark and Light appearance modes.

2. **Application Gateway and Security Engine:**
   - Powered by **FastAPI** (Python 3.13), providing asynchronous ASGI request handling and native OpenAPI documentation.
   - **Authentication:** Stateless JSON Web Tokens (JWT) signed with HMAC-SHA256, enforcing 30-minute access token lifecycles and 7-day refresh tokens.
   - **Password Security:** Multi-round **Bcrypt key-stretching** with random 128-bit salting, mitigating brute-force dictionary attacks.
   - **Role-Based Access Control (RBAC):** Hierarchical dependency injection ensuring strict endpoint isolation (`student`, `faculty`, `admin`).

3. **Multi-Stage Verification & AI Pipeline:**
   - **Stage 1 (Cryptographic Hashing):** When a certificate is uploaded, the byte-stream is processed via SHA-256. If the resulting 64-character hexadecimal digest matches an existing record in the database, the activity is instantly intercepted as a duplicate submission.
   - **Stage 2 (OCR Text Extraction):** The document is preprocessed (grayscale conversion, Lanczos resampling, contrast enhancement) and passed to Tesseract OCR to extract dates, participant names, and keywords ("Winner", "Participation", "Organized by").
   - **Stage 3 (Fuzzy Anomaly Engine):** Normalized Levenshtein distance algorithms compare the OCR-extracted date against the student's claimed date. Discrepancies exceeding the tolerance threshold trigger an automatic `FLAGGED` state, alerting the faculty reviewer with highlighted discrepancy flags.
   - **Stage 4 (Dual Execution Mode):** Implemented with a resilient Celery/Redis background queue architecture with an automated **in-process synchronous fallback**, ensuring that local offline installations without Redis clusters run reliably without crashing.

4. **Dynamic Portfolio & Accreditation Reporting Engine:**
   - **ReportLab PDF Compilation:** Synthesizes an official, high-resolution student portfolio containing verified credentials, category point breakdowns, and an embedded public verification QR backlink.
   - **Public Verification Endpoint (`/verify/{token}`):** Allows external recruiters to query a student's public token and retrieve real-time, non-repudiable proof of authenticity directly from the institution's database.
   - **NAAC/NIRF Aggregator:** Automates Criteria 5.3 calculations, categorizing approved activities into technical, cultural, athletic, and leadership tiers for one-click CSV and PDF audit exports.

---

## VI. Conclusion and Future Scope

This paper provided an exhaustive review of academic credentialing, document fraud detection, and campus activity management systems across 12 prominent research papers. The literature demonstrates that while blockchain guarantees immutability, its gas costs and technical friction prevent practical college-wide adoption for co-curricular micro-activities. Conversely, existing OCR and deep-learning approaches suffer from either template brittleness or unsustainable GPU resource demands. 

By analyzing these limitations, five critical research gaps were identified, establishing the design parameters for the **verifiED** platform. Through its hybrid cryptographic hashing, lightweight OCR anomaly detection, three-tier RBAC workflow, dynamic QR check-ins, and automated NAAC/NIRF reporting, the proposed architecture provides a scalable, cost-effective, and tamper-resistant solution for universities.

**Future Scope:** Future phases of this project will explore:
1. Incorporating zero-knowledge proofs (zk-SNARKs) to allow students to verify minimum activity point thresholds to recruiters without exposing private event details.
2. Training lightweight, quantized Vision Transformer (ViT) edge models to detect generative AI certificate forgery directly within mobile browsers.
3. Establishing inter-institutional API federations to allow seamless credit transfer between affiliated universities under the National Academic Depository (NAD) framework.

---

## References

```
[1]  National Education Policy 2020 (NEP 2020), Ministry of Education, Government of India, New Delhi, 2020.
[2]  M. Turkanović, M. Hölbl, K. Košič, M. Heričko, and A. Kamišalić, "EduCTX: A blockchain-based higher education credit platform," IEEE Access, vol. 6, pp. 5112–5127, 2018.
[3]  M. Jirgensons and J. Kapenieks, "Blockchain solution for electronic health records and higher education credentials," Procedia Computer Science, vol. 149, pp. 107–112, 2020.
[4]  G. Chen, B. Xu, M. Lu, and N.-S. Chen, "Exploring blockchain technology and its potential applications for education," Smart Learning Environments, vol. 5, no. 1, pp. 1–10, 2020.
[5]  J. R. Smith and K. Patel, "Automated academic certificate authentication using Tesseract OCR and machine learning," IEEE Transactions on Learning Technologies, vol. 14, no. 3, pp. 320–332, 2021.
[6]  R. Sharma and P. Kumar, "An optical character recognition and template matching framework for fake certificate detection," Journal of Ambient Intelligence and Humanized Computing, vol. 13, no. 8, pp. 4115–4128, 2022.
[7]  A. Al-Zahrani and M. Al-Ghamdi, "Smart campus framework: Integrating extra-curricular activities with academic performance using learning analytics," IEEE Access, vol. 10, pp. 68420–68434, 2022.
[8]  M. A. Rahman and M. S. Hossain, "Deep learning-based document forgery and tampering detection in academic records," Computers & Security, vol. 124, art. no. 102980, 2023.
[9]  S. Verma and A. Gupta, "Automated institutional accreditation management system for higher education using microservices," International Journal of Information Management Data Insights, vol. 3, no. 2, art. no. 100182, 2023.
[10] A. Kumar and V. Singh, "QR-code enabled attendance and event participation verification in university ecosystems," IEEE Transactions on Services Computing, vol. 16, no. 4, pp. 2780–2792, 2023.
[11] Y. Zhang and H. Liu, "Self-sovereign identity and verifiable credentials in student achievement portfolios," IEEE Internet of Things Journal, vol. 11, no. 2, pp. 1450–1463, 2024.
[12] S. Balasubramanian, D. Morris, and C. Robinson, "AI-powered multimodal fraud detection in educational credentialing systems," ACM Transactions on Computing Education, vol. 24, no. 1, pp. 1–22, 2024.
```
