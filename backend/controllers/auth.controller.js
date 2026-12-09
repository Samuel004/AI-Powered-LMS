import User from "../models/User.model.js";
import bcrypt from "bcryptjs";
import { generateToken } from "../lib/utils.js";

export const signup = async(req,res) => {
    try{
        const { name, email, pass, role = "student" } = req.body || {};

        if(typeof name !== "string" || typeof email !== "string" || typeof pass !== "string"){
            return res.status(400).json({message:"Please fill out all the fields!"});
        }
        const trimmedName = name.trim();
        const normalizedEmail = email.trim().toLowerCase();
        if(!trimmedName || !normalizedEmail || !pass){
            return res.status(400).json({message:"Please fill out all the fields!"});
        }
        if(pass.length < 10){
            return res.status(400).json({message:"Password must have atleast 10 characters!"});
        }
        if(!["student", "instructor"].includes(role)){
            return res.status(400).json({message:"Invalid role!"});
        }

        const existingUser = await User.findOne({email: normalizedEmail});
        if(existingUser) return res.status(400).json({message:"Email already exists!"});

        const salt  = await bcrypt.genSalt(10);

        const hashedPassword = await bcrypt.hash(pass,salt);

        const newUser = await User.create({
            name: trimmedName,
            email: normalizedEmail,
            password:hashedPassword,
            role
        });

        const token = generateToken(newUser,res);
        return res.status(201).json({
            message:"User has been created Successfully!",
            token,
            user:{_id:newUser._id,name:newUser.name,email:newUser.email,role:newUser.role}
        });

    }catch(err){
        return res.status(500).json({message:err.message});
    }
};

export const login = async(req,res) => {
    try{
        const { email, pass } = req.body || {};

        if(typeof email !== "string" || !email.trim()) return res.status(400).json({message:"Enter your Email!!"});
        if(typeof pass !== "string" || !pass) return res.status(400).json({message:"Enter your password!!"});

        const normalizedEmail = email.trim().toLowerCase();
        const user = await User.findOne({email: normalizedEmail});

        if(!user) return res.status(401).json({message:"Invalid email or password!"});
        if(user.isSuspended) return res.status(403).json({message:"Account is suspended!"});

        const isMatch = await bcrypt.compare(pass,user.password);

        if(!isMatch) return res.status(401).json({message:"Invalid email or password!"});


        const token = generateToken(user,res);
        return res.json({
            message:" Logged in Successfully!",
            token,
            user:{_id:user._id,name:user.name,email:user.email,role:user.role}
        });

    }catch(err){
        return res.status(500).json({message:err.message});
    }
};

export const logout = (req,res)=>{
    try{
        
        res.clearCookie("jwt", {
            httpOnly: true,
            sameSite: "strict",
            secure: process.env.NODE_ENV === "production"
        });


        res.status(200).json({message:"Logged out Successfully!"});
    }catch(err){
        console.log("Error",err.message);
        res.status(500).json({message:"Server Error!"});
    }
} 

export const checkAuth = (req,res)=> {
    try{
        res.status(200).json(req.user);
    }catch(err){
        console.log("Error while checking Auth");
        console.log("Error:",err.message);
        return res.status(500).json({message:"Server Error!"});
    }
}