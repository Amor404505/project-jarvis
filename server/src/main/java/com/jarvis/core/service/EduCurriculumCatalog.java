package com.jarvis.core.service;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * 分年龄、年级与上/下学期的知识点与趣味小尝试内容库。
 * 为儿童教育界面提供结构化知识卡片、动手实践步骤和随堂互动测验。
 */
public final class EduCurriculumCatalog {

    private EduCurriculumCatalog() {}

    public record KnowledgeCardView(
            String cardKey,
            String subject,
            String subjectLabel,
            String gradeLevel,
            String semester,
            String semesterLabel,
            String title,
            String summary,
            List<String> keyPoints,
            String funTryTitle,
            List<String> funTrySteps,
            String quizQuestion,
            List<String> quizOptions,
            String quizHint,
            String expectedAnswer,
            int starReward
    ) {}

    public static String normalizeSemester(String raw) {
        if (raw == null || raw.isBlank()) return "UPPER";
        String upper = raw.trim().toUpperCase(Locale.ROOT);
        if ("LOWER".equals(upper) || "下".equals(upper) || "下学期".equals(upper) || "下半学期".equals(upper)) {
            return "LOWER";
        }
        return "UPPER";
    }

    public static String semesterLabel(String semester) {
        return "LOWER".equalsIgnoreCase(semester) ? "下半学期" : "上半学期";
    }

    public static String normalizeGradeBand(String gradeLevel, int ageYears) {
        String g = gradeLevel != null ? gradeLevel.trim() : "";
        if (g.contains("小班") || g.contains("中班") || g.contains("大班") || g.contains("幼儿园") || ageYears <= 6) {
            return "KINDERGARTEN";
        }
        if (g.contains("一年级") || g.contains("二年级") || ageYears <= 8) {
            return "PRIMARY_LOW";
        }
        if (g.contains("三年级") || g.contains("四年级") || ageYears <= 10) {
            return "PRIMARY_MID";
        }
        if (g.contains("五年级") || g.contains("六年级") || ageYears <= 12) {
            return "PRIMARY_HIGH";
        }
        return "MIDDLE_SCHOOL";
    }

    public static List<KnowledgeCardView> listCards(String gradeLevel, int ageYears, String rawSemester, String subjectFilter) {
        String semester = normalizeSemester(rawSemester);
        String semLabel = semesterLabel(semester);
        String band = normalizeGradeBand(gradeLevel, ageYears);
        String displayGrade = (gradeLevel != null && !gradeLevel.isBlank()) ? gradeLevel.trim() : "三年级";

        List<KnowledgeCardView> all = buildBandCards(band, displayGrade, semester, semLabel);
        if (subjectFilter == null || subjectFilter.isBlank() || "ALL".equalsIgnoreCase(subjectFilter)) {
            return all;
        }
        String target = subjectFilter.trim().toUpperCase(Locale.ROOT);
        return all.stream().filter(c -> c.subject().equalsIgnoreCase(target)).toList();
    }

    public static KnowledgeCardView findCard(String gradeLevel, int ageYears, String rawSemester, String cardKey) {
        if (cardKey == null || cardKey.isBlank()) return null;
        return listCards(gradeLevel, ageYears, rawSemester, null).stream()
                .filter(c -> c.cardKey().equals(cardKey.trim()))
                .findFirst()
                .orElse(null);
    }

    private static List<KnowledgeCardView> buildBandCards(String band, String grade, String sem, String semLabel) {
        List<KnowledgeCardView> cards = new ArrayList<>();
        boolean isUpper = "UPPER".equals(sem);

        switch (band) {
            case "KINDERGARTEN" -> {
                cards.add(card(band, sem, "MATH", "数学启蒙", grade, semLabel,
                        isUpper ? "10 以内点数与比大小" : "图形拼搭与加减小游戏",
                        isUpper ? "用小积木或水果一边指一边数，认识数字 1~10 的多少关系。" : "认识圆形、正方形、三角形，体验合并（加）与拿走（减）。",
                        isUpper
                                ? List.of("点数时要一个一个指着数，做到手口一致", "5 比 3 多，3 比 5 少", "0 表示一个都没有")
                                : List.of("三角形有 3 条直直的边、3 个角", "长方形对边一样长，正方形四条边都一样长", "把两堆积木合在一起用加法"),
                        isUpper ? "小尝试：家里零食数一数" : "小尝试：用纸片拼出小狗狗的房子",
                        isUpper
                                ? List.of("拿 6 颗葡萄或积木放在桌上", "先数出其中 4 颗给小狗，看看还剩几颗", "比一比哪一堆更多")
                                : List.of("准备 1 张正方形纸和 1 张三角形纸", "把三角形放到正方形上面当作屋顶", "数一数一共用了几条边"),
                        isUpper ? "桌上有 5 块积木，拿走 2 块给小狗，还剩几块？" : "三角形一共有几条直直的边？",
                        isUpper ? List.of("2块", "3块", "4块", "7块") : List.of("2条", "3条", "4条", "5条"),
                        "伸出小手指比一比，慢慢数一遍哦！",
                        isUpper ? "3块" : "3条",
                        2));
                cards.add(card(band, sem, "SCIENCE", "科学探索", grade, semLabel,
                        isUpper ? "树叶为什么会变色和飘落" : "种子发芽的小秘密",
                        isUpper ? "观察秋天树叶从绿变黄、变红的有趣自然变化。" : "探索阳光、水分和空气怎样唤醒一颗沉睡的小种子。",
                        isUpper
                                ? List.of("夏天树叶有很多绿色的叶绿素帮忙制造营养", "天气变凉时，叶绿素减少，黄色和红色就露出来啦", "落叶回到泥土里还能变成树木的肥料")
                                : List.of("种子发芽最需要适宜的温度、水分和空气", "小根总是先向下长，小芽向上寻找阳光", "不要一次性浇太多水，会让种子喘不过气"),
                        isUpper ? "小尝试：收集 3 片不同颜色的落叶做拓印" : "小尝试：湿纸巾绿豆发芽观察日记",
                        isUpper
                                ? List.of("在公园或小区捡 3 片形状不同的落叶", "垫在白纸下面用蜡笔轻轻涂色", "对比叶脉像不像小树枝")
                                : List.of("找一个小杯子垫上湿润的纸巾", "放 3 颗绿豆每天滴几滴清水", "连续 3 天观察小芽伸出来的样子"),
                        isUpper ? "树叶在秋天变黄，是因为叶子里哪种颜色的色素变少了？" : "小种子发芽时，哪一部分通常先长出来向下钻？",
                        isUpper ? List.of("红色", "绿色", "蓝色", "紫色") : List.of("花朵", "叶子", "小根", "果实"),
                        "想想树叶在夏天最常见是什么颜色呀？",
                        isUpper ? "绿色" : "小根",
                        2));
                cards.add(card(band, sem, "LIFE", "生活小常识", grade, semLabel,
                        isUpper ? "七步洗手法赶跑小细菌" : "垃圾分类小卫士",
                        isUpper ? "学会用流动水和肥皂把小手洗得香香又干净。" : "分辨可回收物、厨余垃圾和其他垃圾，保护地球。",
                        isUpper
                                ? List.of("饭前便后、摸完宠物后都要认真洗手", "手心、手背、指缝、指尖、大拇指和手腕都要搓到", "至少搓洗 20 秒，相当于唱两遍生日快乐歌")
                                : List.of("废纸箱、矿泉水瓶属于可回收物", "果皮、剩菜属于厨余垃圾", "废旧电池要放进有害垃圾桶"),
                        isUpper ? "小尝试：唱着歌计时洗手 20 秒" : "小尝试：给家里 3 件物品找垃圾桶的家",
                        isUpper
                                ? List.of("打湿双手挤出泡泡", "和小狗约定一边心里默唱两遍生日歌一边搓手缝", "用流动清水冲净擦干")
                                : List.of("找一个空矿泉水瓶、一片橘子皮和一张用过的纸巾", "说出它们分别该去哪个颜色的垃圾桶", "帮家里扔一次垃圾吧"),
                        isUpper ? "认真洗手至少要搓洗多少秒才能赶跑大部分细菌？" : "喝完的空塑料矿泉水瓶属于哪一类垃圾？",
                        isUpper ? List.of("3秒", "20秒", "1分钟", "1小时") : List.of("厨余垃圾", "可回收物", "有害垃圾", "其他垃圾"),
                        "大约是唱两遍生日快乐歌的时间哦！",
                        isUpper ? "20秒" : "可回收物",
                        1));
            }
            case "PRIMARY_LOW" -> {
                cards.add(card(band, sem, "MATH", "数学", grade, semLabel,
                        isUpper ? "100 以内进位加与退位减" : "表内乘除法与平均分",
                        isUpper ? "掌握相同数位对齐、满十进一、退一当十的竖式计算秘诀。" : "理解乘法是相同加数的简便运算，学会平均分与口诀求商。",
                        isUpper
                                ? List.of("竖式计算要从个位算起，相同数位对齐", "个位相加满 10，要向十位进 1", "个位不够减，向十位借 1 当 10")
                                : List.of("4 个 6 相加可以写成 4 × 6 = 24", "平均分就是每份分得同样多", "背熟九九乘法口诀，除法也能一秒算出"),
                        isUpper ? "小尝试：用硬币或小棒演示借 1 当 10" : "小尝试：帮小狗平均分 12 块小骨头",
                        isUpper
                                ? List.of("准备 3 捆各 10 根小棒和 2 根散小棒表示 32", "想拿走 7 根时发现散的不够，拆开 1 捆变成 12 根", "拿走 7 根后看看剩几捆几根")
                                : List.of("拿 12 个小物件（豆子或积木）", "试着平均分给 3 只小动物，每只几块？", "如果平均分给 4 只呢？写出两个除法算式"),
                        isUpper ? "计算 42 - 17 时，个位 2 不够减 7，向十位借 1 后个位变成几减 7？" : "把 18 颗星星平均分给 3 个小朋友，每人分到几颗？",
                        isUpper ? List.of("10", "12", "14", "9") : List.of("5颗", "6颗", "7颗", "9颗"),
                        isUpper ? "十位借来的 1 代表 10，加上原来的 2。" : "想一想三（ ）十八？",
                        isUpper ? "12" : "6颗",
                        2));
                cards.add(card(band, sem, "CHINESE", "语文", grade, semLabel,
                        isUpper ? "比喻句与看图写话四要素" : "部首查字法与古诗画面感",
                        isUpper ? "让句子像魔法一样生动：学会「……像……」比喻句与时间地点人物事件四要素。" : "熟练用部首查字典认识生字，读懂古诗里藏着的春天画卷。",
                        isUpper
                                ? List.of("写清楚「什么时候、谁、在哪里、干什么」文章就立起来了", "比喻句要把两个有相似点的事物连起来，如：弯弯的月亮像小船", "标点符号也要占一格，句号表示说完一句话")
                                : List.of("遇到不认识的合体字，先确定偏旁部首再数剩余笔画", "读古诗《咏柳》《村居》时，闭上眼想象春风和纸鸢", "多用「首先、接着、最后」让故事更有顺序"),
                        isUpper ? "小尝试：看家里宠物或玩具说一句四要素+比喻句" : "小尝试：用部首法查 2 个不认识的字",
                        isUpper
                                ? List.of("观察一只小狗或毛绒玩具 30 秒", "用「今天下午，我在客厅……」开头说一句话", "再给它的耳朵或尾巴加一个比喻")
                                : List.of("从课外书里挑一个生字（比如「桥」或「晴」）", "先数它的部首有几画，再数右边剩下几画", "用这个字组两个新词语"),
                        isUpper ? "下面哪句话是完整的比喻句？" : "用部首查字法查「晴」字时，应该先查哪个部首？",
                        isUpper
                                ? List.of("今天天气真好啊！", "圆圆的苹果像红红的小灯笼。", "我喜欢吃苹果和香蕉。", "小狗在草地上跑。")
                                : List.of("青", "月", "日", "目"),
                        isUpper ? "找一找把一种事物比作另一种事物的句子！" : "「晴」和太阳有关，看看左边的偏旁是什么？",
                        isUpper ? "圆圆的苹果像红红的小灯笼。" : "日",
                        2));
                cards.add(card(band, sem, "ENGLISH", "英语", grade, semLabel,
                        isUpper ? "26 个字母发音与日常问候" : "颜色、数字与动物单词表达",
                        isUpper ? "打招呼、介绍自己名字，掌握常见元音字母的有趣发音规律。" : "用 I like... 和 Look at the... 描述喜欢的颜色和小动物。",
                        isUpper
                                ? List.of("Good morning! 用于早上问好，Hello! 全天都能用", "自我介绍可以说：My name is... / I am...", "字母 A E I O U 是 5 个重要的元音字母")
                                : List.of("表达喜欢：I like cute dogs.（我喜欢可爱的小狗）", "询问颜色：What colour is it? — It is yellow.", "复数名词常在末尾加 s，如 two cats"),
                        isUpper ? "小尝试：用英语给小狗做个自我介绍" : "小尝试：找家里 3 种不同颜色的物品用英语点名",
                        isUpper
                                ? List.of("站直面对 3D 小狗说：Hello! My name is ...", "问小狗一句：How are you?", "再说一句 Nice to meet you!")
                                : List.of("找出红色、蓝色、黄色的物品各一样", "指着它们大声说出：It is red / blue / yellow.", "在下方儿童对话框输入英语和老师练习吧"),
                        isUpper ? "早上见到老师和同学，用英语最合适的问候是？" : "想说「我有一只白色的小狗」，哪句英文是对的？",
                        isUpper ? List.of("Good night!", "Good morning!", "Goodbye!", "Thank you!") : List.of("I have a white dog.", "I am a white cat.", "This is a red apple.", "Look at two birds."),
                        isUpper ? "morning 是早上的意思哦！" : "white 是白色，dog 是小狗。",
                        isUpper ? "Good morning!" : "I have a white dog.",
                        2));
                cards.add(card(band, sem, "SCIENCE", "科学探索", grade, semLabel,
                        isUpper ? "磁铁的两极与磁性秘密" : "影子的长短与方向变化",
                        isUpper ? "认识磁铁只吸铁制品、同极相斥异极相吸的奇妙现象。" : "用手电筒当太阳，发现光被挡住时影子怎样随角度变长变短。",
                        isUpper
                                ? List.of("磁铁能隔着纸张、玻璃吸引铁钉或回形针", "磁铁有 N 极和 S 极，两端磁力最强", "相同磁极靠近会推开（相斥），不同磁极靠近会吸住（相吸）")
                                : List.of("产生影子需要三个条件：光源、遮挡物和屏（地面/墙面）", "光源位置越低斜射时，影子越长；正上方照射时，影子最短", "影子的方向总是和光源方向相反"),
                        isUpper ? "小尝试：隔空移动回形针小游戏" : "小尝试：手电筒小狗手影剧场",
                        isUpper
                                ? List.of("把回形针放在一张硬卡纸上面", "拿小磁铁在卡纸下面慢慢移动", "观察回形针是不是跟着走起来了")
                                : List.of("晚上关灯打开手电筒照向白墙", "用手比出小狗耳朵的形状放在光束前", "前后移动手的位置，看墙上影子大小怎么变"),
                        isUpper ? "把两块磁铁的 N 极和 N 极面对面靠近，会发生什么？" : "中午太阳在正头顶上方时，人的影子是一天中怎样的？",
                        isUpper ? List.of("紧紧吸在一起", "互相推开（相斥）", "立刻变成塑料", "消失不见") : List.of("最长的", "最短的", "变成彩色的", "和早上一样长"),
                        isUpper ? "口诀：同极相斥，异极相吸！" : "光从正上方直直照下来，斜影最小哦。",
                        isUpper ? "互相推开（相斥）" : "最短的",
                        2));
            }
            case "PRIMARY_MID" -> {
                cards.add(card(band, sem, "MATH", "数学", grade, semLabel,
                        isUpper ? "两三位数乘法与周长公式" : "分数的初步认识与小数的加减",
                        isUpper ? "灵活拆数口算乘法，理解封闭图形一周的长度就是周长。" : "理解把一个整体平均分成几份，其中的几份就是几分之几；掌握小数点对齐运算。",
                        isUpper
                                ? List.of("长方形周长 = (长 + 宽) × 2，正方形周长 = 边长 × 4", "乘数末尾有 0 时，先算前面非零部分再补回对应个数的 0", "估算可以帮助我们快速检查计算结果是否合理")
                                : List.of("把 1 块披萨平均分成 4 份，每份是它的 1/4", "同分母分数相加减：分母不变，只把分子相加减", "小数加减法的关键是「小数点对齐」"),
                        isUpper ? "小尝试：用软尺或书本量出书桌一圈的周长" : "小尝试：折纸折出 1/4 和 3/8",
                        isUpper
                                ? List.of("用直尺量出数学课本的长和宽（厘米）", "分别用「四条边相加」和「(长+宽)×2」计算周长", "验证两种算式结果是不是完全一致")
                                : List.of("取一张正方形纸先对折一次（变成 1/2）", "再对折一次展开，看看折痕把正方形平均分成了几份", "给其中 3 份涂色，就是 3/4"),
                        isUpper ? "一个正方形草坪边长是 8 米，小狗绕着跑一圈要跑多少米？" : "一块蛋糕平均切成 8 份，吃了 3 份，还剩几分之几？",
                        isUpper ? List.of("16米", "24米", "32米", "64米") : List.of("3/8", "5/8", "5/3", "8/5"),
                        isUpper ? "正方形有 4 条相等的边：8 × 4 = ？" : "总共 8 份，拿走 3 份还剩 5 份，分母依然是 8。",
                        isUpper ? "32米" : "5/8",
                        3));
                cards.add(card(band, sem, "CHINESE", "语文", grade, semLabel,
                        isUpper ? "中心句找段意与拟人修辞" : "复述故事顺序与人物描写方法",
                        isUpper ? "学会抓段落「总起句/总结句」概括段意，用拟人句让小动物和花草「活」起来。" : "借助时间线与关键字复述长故事，从动作、神态、语言体会人物心情。",
                        isUpper
                                ? List.of("中心句常常出现在自然段的第一句或最后一句", "拟人就是把动植物当作人来写（如：小草伸了个懒腰）", "写观察日记要记录连续几天变化的过程")
                                : List.of("按事情的起因、经过、结果来概括故事最不易遗漏", "描写人物时加上具体动作词（蹲下、竖起耳朵、扑过去）会更传神", "修改病句先看成分是否残缺、搭配是否恰当"),
                        isUpper ? "小尝试：为 3D 小狗写一段 3 句话的拟人观察日记" : "小尝试：用「起因-经过-结果」讲一个寓言",
                        isUpper
                                ? List.of("先点击 3D 小狗扔一个球，仔细看它的动作", "不要直接写「小狗去捡球」，试着用拟人的词写它兴奋的心情", "在日记里加上 1 个声音词（如欢快地汪汪叫）")
                                : List.of("挑一个你学过的成语故事（如《守株待兔》或《亡羊补牢》）", "用不超过 3 句话讲出它的起因、经过和结果", "说说这个故事告诉我们什么道理"),
                        isUpper ? "「太阳公公露出了笑脸，向我们招手。」这句话运用了什么修辞手法？" : "阅读一段写人物的文字时，以下哪项最有助于体会人物内心？",
                        isUpper ? List.of("比喻", "拟人", "排比", "夸张") : List.of("只看文章一共有多少字", "抓住动作、神态和心理描写", "数一数有几个逗号", "跳过对话只看开头"),
                        isUpper ? "把太阳当成会笑会招手的人来写哦！" : "动作和表情往往藏着心情。",
                        isUpper ? "拟人" : "抓住动作、神态和心理描写",
                        2));
                cards.add(card(band, sem, "ENGLISH", "英语", grade, semLabel,
                        isUpper ? "一般现在时与 Can 句型" : "现在进行时与频率表达",
                        isUpper ? "学会用 Can you...? 询问能力，理解主语是第三人称单数时动词的变化。" : "用 be + doing 描述正在发生的动作（The dog is running!）。",
                        isUpper
                                ? List.of("Can 后面直接接动词原形：I can swim. / Can it jump?", "否定回答用 No, I can't.", "第三人称单数（he/she/it）后一般现在时动词常加 s 或 es")
                                : List.of("现在进行时结构：be (am/is/are) + 动词-ing", "run 变 ing 要双写 n：running", "常用时间标志词：now, look, listen"),
                        isUpper ? "小尝试：用 3 个 Can 句型指挥 3D 小狗" : "小尝试：用进行时直播小狗追球",
                        isUpper
                                ? List.of("点击小狗的「跳一跳」按钮", "大声造句：Look! The dog can jump!", "再造一个否定句：It can't fly.")
                                : List.of("点击「扔球玩」按钮", "在球滚动时说出：The dog is running now!", "在儿童问答里尝试让 AI 出 3 道时态题"),
                        isUpper ? "想要问「这只小狗会跳吗？」，正确的英文问句是？" : "Look! The cute dog ____ after the ball now.",
                        isUpper ? List.of("Can the dog jump?", "Can the dog jumps?", "Is the dog can jump?", "Does the dog can jump?") : List.of("run", "runs", "is running", "ran"),
                        isUpper ? "情态动词 can 后面动词要用原形哦！" : "句首有 Look!，句末有 now，提示正在发生，用 is + 动词ing（注意双写n）。",
                        isUpper ? "Can the dog jump?" : "is running",
                        3));
                cards.add(card(band, sem, "SCIENCE", "科学探索", grade, semLabel,
                        isUpper ? "空气占据空间与热胀冷缩" : "简单电路与导体/绝缘体",
                        isUpper ? "看不见摸不着的空气其实也有质量、占据空间，并且受热会膨胀。" : "认识电池、导线和小灯泡如何组成闭合回路，分辨哪些材料能导电。",
                        isUpper
                                ? List.of("把塞着干纸团的杯子竖直倒扣进水里，纸团不会湿——证明空气占据空间", "热气球能升空利用了热空气比冷空气轻的原理", "不要挤压密封的受热容器")
                                : List.of("电流必须从电池正极出发，经过用电器回到负极形成闭合回路，灯泡才会亮", "铁丝、铜片、铝箔通常是导体；塑料、干木头、橡胶是绝缘体", "绝不能用家里的 220V 插座做科学实验！"),
                        isUpper ? "小尝试：倒扣杯子干纸团小实验" : "小尝试：找出身边 4 种导体与绝缘体",
                        isUpper
                                ? List.of("在透明塑料杯底塞紧一团干餐巾纸", "垂直把杯口朝下压入装水的盆里", "垂直拿出来摸摸纸团是不是还是干的")
                                : List.of("观察家里台灯的电线外皮和里面的金属丝", "说出为什么外皮用塑料（绝缘体保护安全）而里面用铜丝（导体）", "绝不触碰破损电线"),
                        isUpper ? "把空杯子垂直倒扣压入水中，杯底干纸团没有湿，主要是因为？" : "在标准小灯泡简单电路中，下面哪种材料适合做连接导线？",
                        isUpper ? List.of("纸团防水", "杯子里的空气占据了空间，水进不去", "水太凉了", "重力消失了") : List.of("干木筷", "橡皮擦", "铜丝", "塑料吸管"),
                        isUpper ? "水进不去是因为里面已经被一种看不见的气体占满啦！" : "金属通常是良好的导体哦。",
                        isUpper ? "杯子里的空气占据了空间，水进不去" : "铜丝",
                        3));
            }
            case "PRIMARY_HIGH" -> {
                cards.add(card(band, sem, "MATH", "数学", grade, semLabel,
                        isUpper ? "小数乘除法与多边形面积" : "分数加减、百分数与立体图形体积",
                        isUpper ? "通过转化思想推导平行四边形、三角形和梯形面积，掌握小数乘除精确计算。" : "理解长方体正方体表面积与体积区别，学会百分数折扣与比例应用。",
                        isUpper
                                ? List.of("三角形面积 = 底 × 高 ÷ 2（别忘记除以 2！）", "平行四边形割补可拼成等面积长方形：面积 = 底 × 高", "小数除法把除数化成整数，被除数小数点同步向右移动相同位数")
                                : List.of("长方体体积 = 长 × 宽 × 高，正方体体积 = 棱长³", "求无盖鱼缸玻璃面积时只需算 5 个面", "打八折就是按原价的 80%（0.8 倍）计算"),
                        isUpper ? "小尝试：剪两个完全一样的三角形拼出平行四边形" : "小尝试：算算房间或鞋盒的体积（升/立方厘米）",
                        isUpper
                                ? List.of("剪出两个完全相同的纸质三角形", "把它们的一条相等边拼在一起", "观察拼出的图形是什么，说明为什么要 ÷ 2")
                                : List.of("量出一个鞋盒的长、宽、高（厘米）", "计算它的体积（长×宽×高）和表面积", "想想如果要给它包上礼物纸，算的是体积还是表面积？"),
                        isUpper ? "一个三角形底是 10 厘米，高是 6 厘米，它的面积是多少平方厘米？" : "一件 200 元的儿童书包打八折后是多少元？",
                        isUpper ? List.of("60", "30", "16", "20") : List.of("120元", "160元", "180元", "20元"),
                        isUpper ? "记住公式：底 × 高 ÷ 2！" : "八折就是 200 × 0.8。",
                        isUpper ? "30" : "160元",
                        3));
                cards.add(card(band, sem, "SCIENCE", "科学探索", grade, semLabel,
                        isUpper ? "光的直线传播、反射与折射" : "杠杆省力原理与能量转化",
                        isUpper ? "理解镜面反射（潜望镜）与水杯里筷子「折断」的光折射现象。" : "认识省力杠杆、费力杠杆和等臂杠杆，体会电能、热能、动能间的相互转化。",
                        isUpper
                                ? List.of("光在同种均匀介质中沿直线传播", "平面镜成像规律：像与物体大小相等、左右相反、到镜面距离相等", "光从空气斜射入水中时传播方向会发生偏折（折射）")
                                : List.of("动力臂 > 阻力臂时是省力杠杆（如开瓶器、撬棍）", "动力臂 < 阻力臂时虽费力但省距离（如镊子、筷子）", "电灯发光是电能转化为光能和内能（热能）"),
                        isUpper ? "小尝试：水杯「弯折铅笔」折射实验" : "小尝试：找找家里 3 种不同杠杆工具",
                        isUpper
                                ? List.of("准备一个透明玻璃杯装满大半杯水", "把一根直铅笔斜插进水里", "从侧面看水面交界处，记录铅笔看起来偏折的方向")
                                : List.of("在厨房/书桌找出剪刀、镊子、天平或指甲钳", "指出每个工具的支点在哪里", "判断它是省力还是费力杠杆"),
                        isUpper ? "插进水杯里的直铅笔看起来在水面处弯折了，这种光学现象叫？" : "用镊子夹取小零件时，为什么镊子属于费力杠杆却仍很有用？",
                        isUpper ? List.of("光的直线传播", "光的折射", "光的色散", "小孔成像") : List.of("可以省力一半", "虽然费力但能省距离、夹取更精准灵活", "没有支点", "不需要手用力"),
                        isUpper ? "光穿过空气和水两种不同介质发生偏折哦！" : "想想筷子和镊子，手移动一点点尖端就能动很大或很稳。",
                        isUpper ? "光的折射" : "虽然费力但能省距离、夹取更精准灵活",
                        3));
                cards.add(card(band, sem, "ENGLISH", "英语", grade, semLabel,
                        isUpper ? "一般过去时与不规则动词" : "一般将来时与比较级/最高级",
                        isUpper ? "描述昨天或上周末发生的事，掌握常见动词过去式变化。" : "用 will / be going to 谈论计划，用 -er / more 比较两者差异。",
                        isUpper
                                ? List.of("规则动词过去式加 -ed；不规则动词需特别记忆（go-went, see-saw, eat-ate）", "过去时疑问句用 Did + 主语 + 动词原形？", "时间提示词：yesterday, last week, two days ago")
                                : List.of("将来时：I will visit the museum tomorrow. / I am going to read.", "单音节形容词比较级加 -er（tall -> taller），最高级加 -est", "多音节词用 more / most（more interesting）"),
                        isUpper ? "小尝试：用 3 句过去时记录今天做了什么" : "小尝试：和 AI 用英语对比两只小狗特征",
                        isUpper
                                ? List.of("用 I played / I learned / I read 写 3 个句子", "检查动词是否都换成了过去式", "在儿童问答框让老师帮你批改润色")
                                : List.of("想出两个形容词（cute, fast）", "造一个比较级句子：My dog runs faster than a cat.", "用 will 写一句明天的学习计划"),
                        isUpper ? "Yesterday I ____ a very cute dog in the park." : "This science book is ____ than that comic book.",
                        isUpper ? List.of("see", "sees", "saw", "seeing") : List.of("thick", "thicker", "thickest", "more thick"),
                        isUpper ? "Yesterday 表示昨天，see 的过去式是不规则变化哦。" : "句中有标志词 than，单音节词用比较级 -er。",
                        isUpper ? "saw" : "thicker",
                        3));
            }
            default -> {
                // MIDDLE_SCHOOL (初一 ~ 初三)
                cards.add(card(band, sem, "MATH", "数学", grade, semLabel,
                        isUpper ? "一元一次方程与几何证明逻辑" : "函数图像思维与二次根式/勾股定理",
                        isUpper ? "学会用未知数建立等量关系模型，培养严格的几何因果推理书写。" : "从变量对应关系理解一次/二次函数图像变化，掌握勾股定理数形结合。",
                        isUpper
                                ? List.of("列方程解应用题四步：审、设、列、解与检验", "去分母时方程两边每一项都要乘最简公分母，切忌漏乘常数项", "几何证明做到「步步有据」（由条件推结论）")
                                : List.of("直角三角形两直角边平方和等于斜边平方：a² + b² = c²", "一次函数 y = kx + b 中，k 决定增减性与倾斜度，b 为 y 轴截距", "抛物线开口方向由二次项系数 a 的正负决定"),
                        isUpper ? "小尝试：用方程算算家里电费阶梯分界" : "小尝试：用勾股定理验证家具直角",
                        isUpper
                                ? List.of("设每天节能省电 x 度", "列出 30 天总省电量与电费节省的方程", "试着在儿童问答框出题互测")
                                : List.of("用绳子按 3:4:5 比例打结测量房间角落", "验证 3² + 4² 是否等于 5²", "思考为什么木工常用「勾三股四弦五」校验直角"),
                        isUpper ? "若方程 2(x - 1) = 8，则 x 等于多少？" : "直角三角形两条直角边分别为 6 和 8，斜边长度是？",
                        isUpper ? List.of("3", "4", "5", "6") : List.of("10", "12", "14", "100"),
                        isUpper ? "先两边同时除以 2，再移项。" : "6² + 8² = 36 + 64 = 100，开平方得？",
                        isUpper ? "5" : "10",
                        3));
                cards.add(card(band, sem, "SCIENCE", "物理与科学", grade, semLabel,
                        isUpper ? "欧姆定律与安全用电常识" : "力学平衡、浮力与能量守恒",
                        isUpper ? "理解电压 U、电流 I 与电阻 R 的关系，认识家庭电路并联保护原理。" : "区分平衡力与相互作用力，理解阿基米德浮力公式与机械效率。",
                        isUpper
                                ? List.of("欧姆定律：I = U / R（导体中电流与电压成正比，与电阻成反比）", "家庭电路各用电器之间是并联关系，互不影响且电压均为 220V", "总功率过大或短路会导致干路电流剧增触发空气开关跳闸保护")
                                : List.of("二力平衡四条件：同体、等大、反向、共线", "浮力大小等于物体排开液体所受的重力：F浮 = ρ液 g V排", "能量既不会凭空产生也不会凭空消失，只会转化或转移"),
                        isUpper ? "小尝试：结合智能家居功率计算干路电流" : "小尝试：鸡蛋在清水中加盐浮起来",
                        isUpper
                                ? List.of("查看客厅空调 760W 和灯光 24W 的功率", "套用公式 I = P / U（U=220V）估算电流", "理解为什么智能家居主电箱总闸属于高危敏感保护设备")
                                : List.of("把生鸡蛋放进一杯清水中（会沉底）", "不断加食盐搅拌提高液体密度 ρ液", "观察鸡蛋随着密度增大慢慢上浮的过程"),
                        isUpper ? "家庭电路中，客厅主灯和空调之间是怎样连接的？" : "向沉有鸡蛋的清水里不断加盐搅拌后鸡蛋上浮，主要是因为增大了什么？",
                        isUpper ? List.of("串联", "并联", "混联", "短接") : List.of("鸡蛋自身重力", "液体的密度", "水杯高度", "大气压强"),
                        isUpper ? "关掉客厅灯后空调依然能正常工作，说明互不影响哦！" : "想一想 F浮 = ρ液 g V排 中的 ρ液。",
                        isUpper ? "并联" : "液体的密度",
                        3));
                cards.add(card(band, sem, "ENGLISH", "英语", grade, semLabel,
                        isUpper ? "宾语从句与定语从句基础" : "被动语态与完成时态对比",
                        isUpper ? "学会使用 that / what / if 引导宾语从句，注意从句必须保持陈述语序。" : "区分动作发出者与承受者（be + 过去分词），掌握现在完成时的持续意义。",
                        isUpper
                                ? List.of("宾语从句三大要素：引导词、陈述语序、时态呼应", "错误：Do you know where is he? -> 正确：Do you know where he is?", "关系代词 that/which 指物，who/that 指人")
                                : List.of("被动语态核心结构：be + 动词过去分词（done）", "现在完成时 have/has + done 常与 for + 时间段 或 since 连用", "瞬间动词不能直接和 for three years 连用，需转为延续性状态"),
                        isUpper ? "小尝试：改写 2 句陈述语序宾语从句" : "小尝试：用被动语态描述智能家居自动化",
                        isUpper
                                ? List.of("先写一个疑问句：When will the light turn off?", "加上 Could you tell me 合并成礼貌问句", "检查主语和谓语顺序是否恢复陈述语序")
                                : List.of("尝试翻译：「客厅灯已经被小主人打开了」", "写出：The living room light has been turned on.", "在下方对话框让老师继续出 2 道中考语法变式题")
                        ,
                        isUpper ? "Could you tell me ____?" : "The smart home system ____ by our family every day.",
                        isUpper
                                ? List.of("where does he live", "where he lives", "where did he live", "he lives where")
                                : List.of("uses", "is used", "used", "using"),
                        isUpper ? "宾语从句一定要用「主语 + 谓语」的陈述语序！" : "system 是被家庭使用的，需要被动语态。",
                        isUpper ? "where he lives" : "is used",
                        3));
            }
        }
        return cards;
    }

    private static KnowledgeCardView card(
            String band,
            String sem,
            String subject,
            String subjectLabel,
            String gradeLevel,
            String semesterLabel,
            String title,
            String summary,
            List<String> keyPoints,
            String funTryTitle,
            List<String> funTrySteps,
            String quizQuestion,
            List<String> quizOptions,
            String quizHint,
            String expectedAnswer,
            int starReward
    ) {
        String key = (band + "_" + sem + "_" + subject).toLowerCase(Locale.ROOT);
        return new KnowledgeCardView(
                key,
                subject,
                subjectLabel,
                gradeLevel,
                sem,
                semesterLabel,
                title,
                summary,
                keyPoints,
                funTryTitle,
                funTrySteps,
                quizQuestion,
                quizOptions,
                quizHint,
                expectedAnswer,
                starReward
        );
    }
}
